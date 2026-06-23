import { readFile } from 'node:fs/promises';

import { NextcloudFileMirrorService } from '@oliverlorenz/lib-nextcloud';
import type { NextcloudFileMirrorOptions } from '@oliverlorenz/lib-nextcloud';
import type { TodoTxtStorage } from '@oliverlorenz/lib-todotxt';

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
 */
export class NextcloudMirrorTodoTxtStorage implements TodoTxtStorage {
  /**
   * Creates an adapter, building the underlying `NextcloudFileMirrorService`
   * from the given connection details.
   *
   * @param connection - Nextcloud base URL, username and app password.
   * @param localFilePath - Absolute local path of the mirrored todo.txt file;
   *   must sit under the `localPath` directory passed to {@link start}.
   * @returns A new adapter instance.
   */
  public static createInstance(
    connection: NextcloudConnection,
    localFilePath: string,
  ): NextcloudMirrorTodoTxtStorage {
    return new NextcloudMirrorTodoTxtStorage(
      NextcloudFileMirrorService.create(
        connection.baseUrl,
        connection.username,
        connection.appPassword,
      ),
      localFilePath,
    );
  }

  /**
   * @param mirrorService - Nextcloud file mirror service doing the sync.
   * @param localFilePath - Absolute local path of the mirrored todo.txt file.
   */
  constructor(
    private readonly mirrorService: NextcloudFileMirrorService,
    private readonly localFilePath: string,
  ) {}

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
