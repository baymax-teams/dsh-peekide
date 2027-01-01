# Tests

```sh
node --test "test/*.test.mjs"
```

They need Node.js 22 or later (the plugin itself also runs on 20.19) and Git. What lacks its parts is skipped and says so:

- with the real backend: copy `bin/` from the npm package to the top folder, or set `PEEKIDE_SERVER` to a program you built yourself
- the page that says why PeekIDE does not start: copy `app/` from the npm package
- whether every command of the interface was decided about: put the source of PeekIDE into `upstream/`
