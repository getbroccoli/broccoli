import type { Orm, Tx } from "../db";

/**
 * The options admins choose for a module in Settings › the module, such as an issue tracker's key
 * prefix. Options are only added: a key is never renamed, retyped or removed.
 */
export interface ModuleOptionsContribution<
  Declared extends ModuleOptionDeclarations = ModuleOptionDeclarations,
> {
  /** The Settings page's title and nav entry, such as `Issues`. */
  label: string;
  /** Each option by its key, in the order Settings shows them. */
  declared: Declared;
  /** The module's own profiles whose holders may change its options, besides admins. */
  changedBy?: readonly string[];
  /**
   * A short reason the change may not happen, shown to the person, or null to let it happen. Runs
   * in the change's transaction after core locks the options, so the module's own reads hold.
   */
  refuseChange?(
    tx: Tx,
    change: { previous: ModuleOptionValues<Declared>; next: ModuleOptionValues<Declared> },
  ): Promise<string | null>;
}

/** A module's options by key: a lowercase letter, then letters or digits. */
export type ModuleOptionDeclarations = Readonly<Record<string, ModuleOptionDeclaration>>;

/** One option: its kind, how Settings shows it and the value it has until someone changes it. */
export type ModuleOptionDeclaration = TextModuleOptionDeclaration | IntegerModuleOptionDeclaration;

/** A line of text, such as a key prefix. */
export interface TextModuleOptionDeclaration {
  kind: "text";
  label: string;
  description?: string;
  /** A JavaScript regular expression the whole value matches, with the `u` flag. */
  pattern?: string;
  /** At most 200, the default. */
  maxLength?: number;
  default: string;
}

/** A whole number, such as a start number. */
export interface IntegerModuleOptionDeclaration {
  kind: "integer";
  label: string;
  description?: string;
  min?: number;
  max?: number;
  default: number;
}

/** The options' current values: each one's default until someone changes it. */
export type ModuleOptionValues<Declared extends ModuleOptionDeclarations = ModuleOptionDeclarations> =
  {
    readonly [Key in keyof Declared]: Declared[Key] extends IntegerModuleOptionDeclaration
      ? number
      : Declared[Key] extends TextModuleOptionDeclaration
        ? string
        : string | number;
  };

/** A module's own options, which its `create` takes as `options`. */
export interface ModuleOptionsReader<
  Declared extends ModuleOptionDeclarations = ModuleOptionDeclarations,
> {
  /**
   * The current values, holding them until `db`'s transaction ends so a change waits for it; read
   * when used, before locking the module's own rows, never in `create`.
   */
  read(db: Orm | Tx): Promise<ModuleOptionValues<Declared>>;
}
