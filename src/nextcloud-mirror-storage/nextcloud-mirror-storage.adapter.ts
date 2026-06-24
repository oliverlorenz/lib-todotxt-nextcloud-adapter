import { watch } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, dirname } from 'node:path';
import type { FSWatcher } from 'node:fs';

import { NextcloudFileMirrorService } from '@oliverlorenz/lib-nextcloud';
import type { NextcloudFileMirrorOptions } from '@oliverlorenz/lib-nextcloud';
import type { TodoTxtChangeListener, TodoTxtStorage, Unsubscribe } from '@oliverlorenz/lib-todotxt';

import type { NextcloudConnection } from '../nextcloud-storage';

/**
 * Mirror-based Nextcloud implementation of the {@link TodoTxtStorage} port.
 *
 * @remarks
 * Builds on `@oliverlorenz/lib-nextcloud`'s `NextcloudFileMirrorService`, which
 * keeps a remote↔local directory pair in sync (notify_push with a polling
 * fallback). Reads come from the locally mirrored file — fast and available
 * offline — while writes go through the mirror (written locally and uploaded).
 *
 * Call {@link NextcloudMirrorTodoTxtStorage.start} before reading or writing,
 * and {@link NextcloudMirrorTodoTxtStorage.stop} when finished.
 *
 * {@link NextcloudMirrorTodoTxtStorage.onChanged} always fires for writes made
 * through this adapter. Remote changes pulled in by the mirror are surfaced too
 * when `watchExternalChanges` is enabled via the constructor: because the mirror
 * writes the local file when it syncs from the server, watching that file
 * detects edits made by other clients. Watching is opt-in because it keeps an
 * `fs.watch` handle open while listeners are subscribed.
 */
export class NextcloudMirrorTodoTxtStorage implements TodoTxtStorage {
  /**
   * Creates an adapter, building the underlying `NextcloudFileMirrorService`
   * from the given connection details.
   *
   * @param connection - Nextcloud base URL, username and app password.
   * @param localFilePath - Absolute local path of the mirrored todo.txt file;
   *   must sit under the `localPath` directory passed to {@link start}.
   * @param watchExternalChanges - When `true`, remote changes pulled into the
   *   local mirror are surfaced through
   *   {@link NextcloudMirrorTodoTxtStorage.onChanged}. Defaults to `false`.
   * @returns A new adapter instance.
   */
  public static createInstance(
    connection: NextcloudConnection,
    localFilePath: string,
    watchExternalChanges = false,
  ): NextcloudMirrorTodoTxtStorage {
    return new NextcloudMirrorTodoTxtStorage(
      NextcloudFileMirrorService.create(
        connection.baseUrl,
        connection.username,
        connection.appPassword,
      ),
      localFilePath,
      watchExternalChanges,
    );
  }

  /**
   * @param mirrorService - Nextcloud file mirror service doing the sync.
   * @param localFilePath - Absolute local path of the mirrored todo.txt file.
   * @param watchExternalChanges - Enables `fs.watch`-based detection of remote
   *   changes pulled into the local mirror.
   */
  constructor(
    private readonly mirrorService: NextcloudFileMirrorService,
    private readonly localFilePath: string,
    private readonly watchExternalChanges: boolean = false,
  ) {}

  private readonly listeners = new Set<TodoTxtChangeListener>();
  private watcher?: FSWatcher;
  private hasEmitted = false;
  private lastEmitted: string | undefined;

  /**
   * Starts mirroring the configured directory pair and performs the initial
   * sync. Must be awaited before the first read or write.
   *
   * @param options - Mirror options, including the remote and local directory.
   */
  public async start(options: NextcloudFileMirrorOptions): Promise<void> {
    await this.mirrorService.start(options);
  }

  /** Stops mirroring and releases the underlying connection. */
  public stop(): void {
    this.mirrorService.stop();
  }

  /** @inheritDoc */
  public async read(): Promise<string | undefined> {
    try {
      return await readFile(this.localFilePath, 'utf8');
    } catch (error) {
      if (this.isFileNotFound(error)) {
        return undefined;
      }
      throw error;
    }
  }

  /** @inheritDoc */
  public async write(content: string): Promise<void> {
    await this.mirrorService.writeFile(this.localFilePath, content);
    this.emit(content);
  }

  /** @inheritDoc */
  public onChanged(listener: TodoTxtChangeListener): Unsubscribe {
    this.listeners.add(listener);
    if (this.watchExternalChanges) {
      this.startWatching();
    }
    return (): void => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) {
        this.stopWatching();
      }
    };
  }

  private emit(content: string | undefined): void {
    this.hasEmitted = true;
    this.lastEmitted = content;
    for (const listener of this.listeners) {
      listener(content);
    }
  }

  private startWatching(): void {
    if (this.watcher !== undefined) {
      return;
    }
    const fileName = basename(this.localFilePath);
    this.watcher = watch(dirname(this.localFilePath), (_eventType, changedName) => {
      if (changedName !== null && changedName !== fileName) {
        return;
      }
      void this.emitExternalChange();
    });
  }

  private stopWatching(): void {
    if (this.watcher === undefined) {
      return;
    }
    this.watcher.close();
    this.watcher = undefined;
  }

  private async emitExternalChange(): Promise<void> {
    let content: string | undefined;
    try {
      content = await this.read();
    } catch {
      return;
    }
    if (this.hasEmitted && content === this.lastEmitted) {
      return;
    }
    this.emit(content);
  }

  private isFileNotFound(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code: unknown }).code === 'ENOENT'
    );
  }
}
