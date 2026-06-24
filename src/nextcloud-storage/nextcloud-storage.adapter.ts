import { NextcloudFileService } from '@oliverlorenz/lib-nextcloud';
import type { TodoTxtChangeListener, TodoTxtStorage, Unsubscribe } from '@oliverlorenz/lib-todotxt';

import type { NextcloudConnection } from './nextcloud-storage.types';

/**
 * Nextcloud (WebDAV) implementation of the {@link TodoTxtStorage} port defined
 * in `@oliverlorenz/lib-todotxt`.
 *
 * @remarks
 * Reads and writes a single UTF-8 todo.txt file stored in Nextcloud via the
 * `NextcloudFileService` of `@oliverlorenz/lib-nextcloud`. A missing remote file
 * on {@link NextcloudTodoTxtStorage.read} is treated as "no document yet"
 * (returns `undefined`) rather than an error, so a first write can create it.
 */
export class NextcloudTodoTxtStorage implements TodoTxtStorage {
  /**
   * Creates an adapter, building the underlying `NextcloudFileService` from the
   * given connection details.
   *
   * @param connection - Nextcloud base URL, username and app password.
   * @param filePath - Remote path to the todo.txt file, relative to the user's
   *   files root (e.g. `Documents/todo.txt`).
   * @returns A new adapter instance.
   */
  public static createInstance(
    connection: NextcloudConnection,
    filePath: string,
  ): NextcloudTodoTxtStorage {
    return new NextcloudTodoTxtStorage(
      NextcloudFileService.create(connection.baseUrl, connection.username, connection.appPassword),
      filePath,
    );
  }

  /**
   * @param fileService - Nextcloud file service used for the WebDAV transfers.
   * @param filePath - Remote path to the todo.txt file.
   */
  constructor(
    private readonly fileService: NextcloudFileService,
    private readonly filePath: string,
  ) {}

  private readonly listeners = new Set<TodoTxtChangeListener>();

  /** @inheritDoc */
  public async read(): Promise<string | undefined> {
    try {
      const content = await this.fileService.download(this.filePath);
      return content.toString('utf8');
    } catch (error) {
      if (this.isNotFound(error)) {
        return undefined;
      }
      throw error;
    }
  }

  /** @inheritDoc */
  public async write(content: string): Promise<void> {
    const uploaded = await this.fileService.upload(this.filePath, Buffer.from(content, 'utf8'));
    if (!uploaded) {
      throw new Error(`Failed to write todo.txt to Nextcloud at "${this.filePath}"`);
    }
    this.emit(content);
  }

  /**
   * @inheritDoc
   * @remarks
   * Fires only for writes made through this adapter. Remote changes by other
   * clients are not observed; read the document again to pick them up.
   */
  public onChanged(listener: TodoTxtChangeListener): Unsubscribe {
    this.listeners.add(listener);
    return (): void => {
      this.listeners.delete(listener);
    };
  }

  private emit(content: string | undefined): void {
    for (const listener of this.listeners) {
      listener(content);
    }
  }

  private isNotFound(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'status' in error &&
      (error as { status: unknown }).status === 404
    );
  }
}
