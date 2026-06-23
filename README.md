# lib-todotxt-nextcloud-adapter

A Nextcloud (WebDAV) adapter that implements the `TodoTxtStorage` driven port of
[`@oliverlorenz/lib-todotxt`](https://github.com/oliverlorenz/lib-todotxt). It
reads and writes a single UTF-8 todo.txt file stored in Nextcloud, using
[`@oliverlorenz/lib-nextcloud`](https://github.com/oliverlorenz/lib-nextcloud)
under the hood, keeping the parsing core free of any storage concerns.

## Installation

This package is published to the GitHub npm registry. Add a `.npmrc` that points
the `@oliverlorenz` scope at GitHub Packages:

```text
@oliverlorenz:registry=https://npm.pkg.github.com
```

Then install the adapter alongside the core library (the core is a peer
dependency; `@oliverlorenz/lib-nextcloud` is bundled as a regular dependency):

```bash
npm install @oliverlorenz/lib-todotxt-nextcloud-adapter @oliverlorenz/lib-todotxt
```

## Usage

`NextcloudTodoTxtStorage` plugs into `TodoTxtService` from the core library as
the persistence backend. Use `createInstance` with your Nextcloud connection
details and the remote file path:

```ts
import { TodoTxtService } from '@oliverlorenz/lib-todotxt';
import { NextcloudTodoTxtStorage } from '@oliverlorenz/lib-todotxt-nextcloud-adapter';

const service = TodoTxtService.createInstance(
  NextcloudTodoTxtStorage.createInstance(
    {
      baseUrl: 'https://cloud.example.com',
      username: 'alice',
      appPassword: process.env.NEXTCLOUD_APP_PASSWORD ?? '',
    },
    'Documents/todo.txt',
  ),
);

const list = await service.load(); // TaskList | undefined (undefined if no document yet)
const guaranteed = await service.loadOrFail(); // TaskList, throws if no document

await service.save(guaranteed.active());
```

Use an [app password](https://docs.nextcloud.com/server/latest/user_manual/en/session_management.html#managing-devices)
rather than the account password. The `filePath` is relative to the user's files
root.

You can also use the adapter directly against the raw `read()` / `write()` port:

```ts
import { NextcloudTodoTxtStorage } from '@oliverlorenz/lib-todotxt-nextcloud-adapter';

const storage = NextcloudTodoTxtStorage.createInstance(
  { baseUrl: 'https://cloud.example.com', username: 'alice', appPassword: 'app-pw' },
  'Documents/todo.txt',
);

await storage.read(); // string | undefined — undefined when the remote file does not exist yet
await storage.write('Call Mom @phone\nx 2011-03-03 Pay bills');
```

For full control you can inject a pre-built `NextcloudFileService` via the
constructor instead of `createInstance`.

### Mirror variant (local-first)

`NextcloudMirrorTodoTxtStorage` builds on `@oliverlorenz/lib-nextcloud`'s
`NextcloudFileMirrorService`, which keeps a remote↔local directory pair in sync
(notify_push with a polling fallback). Reads come from the locally mirrored file
— fast and available offline — while writes are written locally and uploaded.
Call `start()` before use and `stop()` when finished:

```ts
import { TodoTxtService } from '@oliverlorenz/lib-todotxt';
import { NextcloudMirrorTodoTxtStorage } from '@oliverlorenz/lib-todotxt-nextcloud-adapter';

const storage = NextcloudMirrorTodoTxtStorage.createInstance(
  { baseUrl: 'https://cloud.example.com', username: 'alice', appPassword: 'app-pw' },
  '/var/todo/todo.txt', // local file, under the mirrored localPath below
);

await storage.start({ remotePath: 'Documents', localPath: '/var/todo' });

const service = TodoTxtService.createInstance(storage);
const list = await service.loadOrFail();
await service.save(list.active());

storage.stop();
```

The `localFilePath` must sit under the `localPath` directory passed to `start()`.

For the mirror variant, `read()` returns the local file's UTF-8 content (or
`undefined` while it does not exist yet) and `write(content)` writes locally and
uploads through the mirror.

### Behaviour (direct adapter)

- `read()` downloads the remote file and returns its content as a UTF-8 string,
  or `undefined` when the file does not exist yet (WebDAV `404`), so a first
  `write()` can create it.
- `write(content)` uploads the full content as UTF-8, replacing any existing
  content; it throws if Nextcloud reports the upload as failed.
- Errors other than "not found" are re-thrown unchanged.

## Architecture

This package is one adapter in the hexagonal (ports & adapters) architecture of
`@oliverlorenz/lib-todotxt`:

```text
core (domain + parser)   ── depends on ──▶   TodoTxtStorage (port)
                                                      ▲
                                          implemented by adapters
                                          (in-memory, file system, Nextcloud, …)
```

The core defines the `TodoTxtStorage` port; this package provides the Nextcloud
implementation. The file-system adapter lives in
[`@oliverlorenz/lib-todotxt-filesystem-adapter`](https://github.com/oliverlorenz/lib-todotxt-filesystem-adapter).
