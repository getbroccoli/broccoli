# @getbroccoli/create-module

Starts a Broccoli module from the working parking template.

```sh
npm create @getbroccoli/module@latest <folder> -- --sdk <version> --web-sdk <version>
```

`--sdk` and `--web-sdk` write the SDK and web SDK ranges the instance runs into the generated `package.json` and `broccoli-module.json`. Pass both flags or neither; without them the template's own ranges are kept. Each version must be `X.Y.Z`, and a malformed or half-given pair is refused before anything is copied.
