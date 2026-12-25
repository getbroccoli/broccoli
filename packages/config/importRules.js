import { existsSync, readFileSync, statSync } from "node:fs";
import { isBuiltin } from "node:module";
import { dirname, join, matchesGlob, relative } from "node:path";
import { createTypeScriptImportResolver } from "eslint-import-resolver-typescript";

const RULES_FILE = "importRules.json";
// What a package says about itself, which its own code may read.
const OWN_MANIFESTS = ["package.json", "broccoli-module.json"];
const SOURCE_EXTENSIONS = ["ts", "tsx"];
const ALL_TESTS = "*";
// Import, export, require and import() sources, in a string literal or a template without
// substitutions, also inside a TypeScript assertion.
const DEPENDENCY_SOURCES =
  ":matches(ImportDeclaration, ExportAllDeclaration, ExportNamedDeclaration, ImportExpression, " +
  "TSImportType, TSExternalModuleReference, CallExpression[callee.name=require]) > *, " +
  "TSImportType > TSLiteralType > Literal";
const TYPE_ASSERTIONS = [
  "TSAsExpression",
  "TSSatisfiesExpression",
  "TSTypeAssertion",
  "TSNonNullExpression",
];
const MESSAGES = {
  // Tells the reader, often an agent, how to fix the import, not only that it is refused.
  importRefused:
    `${RULES_FILE} does not allow "{{source}}" here. Import another folder through its ` +
    `index.ts, never its inner files. If this import is intended, add the target to this ` +
    `element's list in ${RULES_FILE}; tests never import test files.`,
  // Names the element whose allow lists apply, also to a file in one of its layer folders.
  packageRefused:
    `${RULES_FILE} does not allow the package "{{source}}" in "{{element}}". If this ` +
    `import is intended, add it to allowedPackages["{{element}}"], or to ` +
    `allowedTestPackages["{{element}}"] when only its tests use it.`,
  refusedPackage: `${RULES_FILE} refuses "{{source}}" in this package.`,
  unknownFile: `${RULES_FILE} has no element for this file: add one, or move the file into one.`,
};

/**
 * Builds the ESLint config that enforces a package's `importRules.json`: what each element
 * (a folder or a single file) may import, through which entry point, and without cycles, and
 * which packages (`refusedPackages`, patterns of import sources) no file may import unless its
 * element's `allowedPackages` names them. An element in `allowedPackages` imports only the packages
 * listed there, its tests also those in `allowedTestPackages`.
 * @param {string} packageDir Absolute path of the package that holds `importRules.json`.
 */
export function importRulesConfig(packageDir) {
  const rules = readRules(packageDir);
  validateRules(rules, packageDir);
  const elements = expandElements(rules, packageDir);
  rejectCycles(elements);
  return [
    {
      files: ["{codegen,src,test,web}/**/*.{js,ts,tsx}"],
      plugins: {
        broccoliImports: { rules: { "import-rules": importRule(packageDir, elements, rules) } },
      },
      rules: { "broccoliImports/import-rules": "error" },
    },
  ];
}

/**
 * The rule that checks every import of a file against its element's lists. It describes each
 * file once and looks its imports up in sets, so the cost does not grow with the number of rules.
 */
function importRule(packageDir, elements, rules) {
  const describe = fileDescriber(packageDir, elements);
  const targets = allowedTargets(elements, rules);
  let resolver;
  const resolve = (source, filename) => {
    resolver ??= createTypeScriptImportResolver({ project: join(packageDir, "tsconfig.json") });
    const { found, path } = resolver.resolve(source, filename);
    return found ? path : null;
  };

  const localRefusal = (from, to) => {
    if (!to || to.isTest) return { messageId: "importRefused" };
    if (to.element === from.element) return null;
    const entered =
      to.isIndex || elements.get(to.element).isFile || rules.deepImports.includes(to.element);
    const allowed = targets.get(from.element)[from.isTest ? "test" : "source"];
    return entered && allowed.has(to.element) ? null : { messageId: "importRefused" };
  };
  /** A listed package passes a refusal; an element with a list refuses every other package. */
  const packageRefusal = (from, source, isExternal) => {
    // A package is matched by its name, without the subpath.
    const name = source
      .split("/")
      .slice(0, source.startsWith("@") ? 2 : 1)
      .join("/");
    const owner = elements.get(from.element).owner;
    const listed = rules.allowedPackages[owner];
    const allowed = [
      ...(listed ?? []),
      ...(from.isTest ? (rules.allowedTestPackages[owner] ?? []) : []),
    ];
    if (listed && matchesAny(name, allowed)) return null;
    if (isExternal && matchesAny(name, rules.refusedPackages))
      return { messageId: "refusedPackage" };
    return listed ? { messageId: "packageRefused", data: { element: owner } } : null;
  };
  const refusal = (from, source, filename) => {
    if (isBuiltin(source)) return packageRefusal(from, source, false);
    // Another workspace package is a dependency like any other, reached by its name.
    if (source.startsWith("@getbroccoli/")) return packageRefusal(from, source, true);
    const path = resolve(source, filename);
    if (path && OWN_MANIFESTS.includes(relative(packageDir, path))) return null;
    const isPackage = path ? path.includes("node_modules") : /^(\w|@)/.test(source);
    return isPackage
      ? packageRefusal(from, source, true)
      : localRefusal(from, path && describe(path));
  };

  return {
    meta: { type: "problem", messages: MESSAGES, schema: [] },
    create(context) {
      const from = describe(context.filename);
      if (!from) return { Program: (node) => context.report({ node, messageId: "unknownFile" }) };
      return {
        [DEPENDENCY_SOURCES](node) {
          const source = sourceOf(node);
          const refused = source !== null && refusal(from, source, context.filename);
          if (refused) context.report({ node, ...refused, data: { source, ...refused.data } });
        },
      };
    },
  };
}

/**
 * Describes a file by its element, whether it is a test, and whether it is its folder's entry
 * point, or returns undefined for a file in no element. Each path is described once.
 */
function fileDescriber(packageDir, elements) {
  const descriptions = new Map();
  const describePath = (path) => {
    for (let folder = dirname(path); folder !== "."; folder = dirname(folder)) {
      if (elements.get(folder)?.isFile !== false) continue;
      return {
        element: folder,
        isTest: matchesGlob(path, `${folder}/**/*.test.{${SOURCE_EXTENSIONS}}`),
        isIndex: matchesGlob(path, `${folder}/index.{${SOURCE_EXTENSIONS}}`),
      };
    }
    // A single-file element also covers the file's own tests.
    for (const [element, { isFile }] of elements) {
      if (!isFile) continue;
      const isTest = matchesGlob(path, `${element}.*test.{${SOURCE_EXTENSIONS}}`);
      if (isTest || matchesAny(path, singleFilePatterns(packageDir, element))) {
        return { element, isTest, isIndex: false };
      }
    }
    return undefined;
  };
  return (filename) => {
    if (!descriptions.has(filename)) {
      descriptions.set(filename, describePath(relative(packageDir, filename)));
    }
    return descriptions.get(filename);
  };
}

/** What each element's files and its tests may import, besides its own files and packages. */
function allowedTargets(elements, { testsMayImport }) {
  return new Map(
    [...elements].map(([path, { owner, isFile, allowed }]) => [
      path,
      {
        source: new Set(allowed),
        test: new Set([
          ...allowed,
          ...(isFile ? [path] : []),
          ...(testsMayImport[ALL_TESTS] ?? []),
          ...(testsMayImport[owner] ?? []),
        ]),
      },
    ]),
  );
}

/** The import source a dependency node holds, or null when only the running code knows it. */
function sourceOf(node) {
  let expression = node;
  while (TYPE_ASSERTIONS.includes(expression.type)) expression = expression.expression;
  if (expression.type === "Literal" && typeof expression.value === "string") {
    return expression.value;
  }
  if (expression.type === "TemplateLiteral" && expression.expressions.length === 0) {
    return expression.quasis[0].value.cooked;
  }
  return null;
}

function matchesAny(path, patterns) {
  return [patterns].flat().some((pattern) => matchesGlob(path, pattern));
}

/** Throws on the first path that does not exist or target that is not an element or layer. */
function validateRules(
  { elements, layers, deepImports, testsMayImport, allowedPackages, allowedTestPackages },
  packageDir,
) {
  const requireElements = (from, targets) => {
    for (const target of targets) {
      requireExisting(packageDir, target);
      if (!Object.hasOwn(elements, target) && !isLayerOfElement(target, elements, layers)) {
        fail(`"${from}" lists "${target}", which is not an element`);
      }
    }
  };

  for (const [path, targets] of Object.entries(elements)) {
    requireExisting(packageDir, path);
    requireElements(path, targets);
  }
  // A file inside a folder element belongs to that folder element.
  for (const path of Object.keys(elements)) {
    if (isFolderOnDisk(join(packageDir, path))) continue;
    const folder = Object.keys(elements).find((other) => path.startsWith(`${other}/`));
    if (folder) fail(`"${path}" is a file inside element "${folder}"`);
  }
  for (const [layer, siblings] of Object.entries(layers)) {
    for (const sibling of siblings) {
      if (!Object.hasOwn(layers, sibling)) {
        fail(`layer "${layer}" lists "${sibling}", which is not a layer`);
      }
    }
  }
  deepImports.forEach((path) => requireExisting(packageDir, path));
  for (const path of Object.keys(allowedPackages)) {
    requireExisting(packageDir, path);
    if (!Object.hasOwn(elements, path))
      fail(`allowedPackages lists "${path}", which is not an element`);
  }
  for (const path of Object.keys(allowedTestPackages)) {
    if (!Object.hasOwn(allowedPackages, path)) {
      fail(`allowedTestPackages lists "${path}", which has no allowedPackages`);
    }
  }
  for (const [path, targets] of Object.entries(testsMayImport)) {
    if (path !== ALL_TESTS) requireExisting(packageDir, path);
    requireElements(path, targets);
  }
}

/**
 * Returns every element with what it may import. A layer folder inside an element becomes an
 * element of its own (`src/modules/company/app`), owned by that element.
 * @returns {Map<string, { owner: string, isFile: boolean, allowed: string[] }>}
 */
function expandElements({ elements, layers }, packageDir) {
  const expanded = new Map();
  for (const [path, targets] of Object.entries(elements)) {
    const isFile = !isFolderOnDisk(join(packageDir, path));
    const ownLayers = isFile
      ? []
      : Object.keys(layers).filter((layer) => isFolderOnDisk(join(packageDir, path, layer)));
    expanded.set(path, {
      owner: path,
      isFile,
      allowed: [...targets, ...ownLayers.map((layer) => `${path}/${layer}`)],
    });
    for (const layer of ownLayers) {
      const siblings = layers[layer].filter((sibling) => ownLayers.includes(sibling));
      expanded.set(`${path}/${layer}`, {
        owner: path,
        isFile: false,
        allowed: [...siblings.map((sibling) => `${path}/${sibling}`), ...targets],
      });
    }
  }
  return expanded;
}

/** Reads the rules and replaces each target pattern with the elements it matches. */
function readRules(packageDir) {
  const rules = {
    elements: {},
    layers: {},
    deepImports: [],
    testsMayImport: {},
    refusedPackages: [],
    allowedPackages: {},
    allowedTestPackages: {},
    ...JSON.parse(readFileSync(join(packageDir, RULES_FILE), "utf8")),
  };
  const paths = Object.keys(rules.elements);
  const expand = (lists) =>
    Object.fromEntries(
      Object.entries(lists).map(([from, targets]) => [from, expandTargets(from, targets, paths)]),
    );
  return {
    ...rules,
    elements: expand(rules.elements),
    testsMayImport: expand(rules.testsMayImport),
  };
}

/**
 * `src/core/*` adds every element it matches except `from` itself; `!src/core/server` removes
 * what it matches. Exact paths pass through for validation.
 */
function expandTargets(from, targets, paths) {
  const expanded = new Set();
  for (const target of targets) {
    const isRemoval = target.startsWith("!");
    const pattern = isRemoval ? target.slice(1) : target;
    const isGlob = /[*?[{]/.test(pattern);
    const matches = isGlob
      ? paths.filter((path) => path !== from && matchesGlob(path, pattern))
      : [pattern];
    if (matches.length === 0) fail(`"${from}" lists "${target}", which matches no element`);
    for (const path of matches) {
      if (isRemoval) expanded.delete(path);
      else expanded.add(path);
    }
  }
  return [...expanded];
}

/** Whether `path` is a layer folder of an element, such as `src/core/instance/db`. */
function isLayerOfElement(path, elements, layers) {
  const separator = path.lastIndexOf("/");
  return (
    Object.hasOwn(elements, path.slice(0, separator)) &&
    Object.hasOwn(layers, path.slice(separator + 1))
  );
}

/** A source file also covers its tests (`logger.test.ts`); another file stands for itself. */
function singleFilePatterns(packageDir, path) {
  if (isFileOnDisk(join(packageDir, path))) return path;
  return [`${path}.{${SOURCE_EXTENSIONS}}`, `${path}.*test.{${SOURCE_EXTENSIONS}}`];
}

/** Throws on the first cycle in the declared graph, naming its elements in order. */
function rejectCycles(elements) {
  const finished = new Set();
  const visit = (path, trail) => {
    if (trail.includes(path)) {
      fail(`import cycle: ${[...trail.slice(trail.indexOf(path)), path].join(" → ")}`);
    }
    if (finished.has(path)) return;
    for (const target of elements.get(path).allowed) visit(target, [...trail, path]);
    finished.add(path);
  };
  for (const path of elements.keys()) visit(path, []);
}

function requireExisting(packageDir, path) {
  const candidates = [path, ...SOURCE_EXTENSIONS.map((extension) => `${path}.${extension}`)];
  if (!candidates.some((candidate) => existsSync(join(packageDir, candidate)))) {
    fail(`"${path}" does not exist`);
  }
}

function isFolderOnDisk(path) {
  return existsSync(path) && statSync(path).isDirectory();
}

function isFileOnDisk(path) {
  return existsSync(path) && statSync(path).isFile();
}

function fail(problem) {
  throw new Error(`${RULES_FILE}: ${problem}`);
}
