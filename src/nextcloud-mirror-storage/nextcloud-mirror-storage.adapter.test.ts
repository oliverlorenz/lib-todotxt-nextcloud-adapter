import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { NextcloudFileMirrorService } from '@oliverlorenz/lib-nextcloud';
import type { NextcloudFileMirrorOptions } from '@oliverlorenz/lib-nextcloud';
import { mockReset } from 'jest-mock-extended';

import { NextcloudMirrorTodoTxtStorage } from './nextcloud-mirror-storage.adapter';
import { mockNextcloudFileMirrorService } from './nextcloud-mirror-storage.mocks';

import type { TodoTxtChangeListener } from '@oliverlorenz/lib-todotxt';

jest.mock('@oliverlorenz/lib-nextcloud', () => ({
  NextcloudFileMirrorService: { create: jest.fn() },
}));

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe('NextcloudMirrorTodoTxtStorage', () => {
  let dir: string;
  let localFilePath: string;
  let storage: NextcloudMirrorTodoTxtStorage;

  beforeEach(async () => {
    mockReset(mockNextcloudFileMirrorService);
    jest.mocked(NextcloudFileMirrorService.create).mockReset();
    dir = await mkdtemp(join(tmpdir(), 'todotxt-mirror-'));
    localFilePath = join(dir, 'todo.txt');
    storage = new NextcloudMirrorTodoTxtStorage(mockNextcloudFileMirrorService, localFilePath);
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  describe('read', () => {
    it('returns the local mirrored file content', async () => {
      await writeFile(localFilePath, 'Call Mom', 'utf8');

      await expect(storage.read()).resolves.toBe('Call Mom');
    });

    it('returns undefined when the local file does not exist yet', async () => {
      await expect(storage.read()).resolves.toBeUndefined();
    });

    it('rethrows errors that are not "file not found"', async () => {
      const directoryStorage = new NextcloudMirrorTodoTxtStorage(
        mockNextcloudFileMirrorService,
        dir,
      );

      await expect(directoryStorage.read()).rejects.toThrow();
    });
  });

  describe('write', () => {
    it('writes through the mirror service', async () => {
      await storage.write('Pay bills');

      expect(mockNextcloudFileMirrorService.writeFile).toHaveBeenCalledWith(
        localFilePath,
        'Pay bills',
      );
    });
  });

  describe('start / stop', () => {
    it('starts the mirror with the given options', async () => {
      const options: NextcloudFileMirrorOptions = {
        remotePath: 'Documents',
        localPath: '/var/todo',
      };

      await storage.start(options);

      expect(mockNextcloudFileMirrorService.start).toHaveBeenCalledWith(options);
    });

    it('stops the mirror', () => {
      storage.stop();

      expect(mockNextcloudFileMirrorService.stop).toHaveBeenCalledTimes(1);
    });
  });

  describe('onChanged', () => {
    it('notifies a subscribed listener with the content on write', async () => {
      const listener = jest.fn();
      storage.onChanged(listener);

      await storage.write('Pay bills');

      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener).toHaveBeenCalledWith('Pay bills');
    });

    it('stops notifying a listener after it unsubscribes', async () => {
      const listener = jest.fn();
      const unsubscribe = storage.onChanged(listener);

      unsubscribe();
      await storage.write('Pay bills');

      expect(listener).not.toHaveBeenCalled();
    });

    it('does not observe external changes when watching is disabled', async () => {
      const listener = jest.fn();
      storage.onChanged(listener);

      await writeFile(localFilePath, 'pulled from server', 'utf8');
      await sleep(150);

      expect(listener).not.toHaveBeenCalled();
    });
  });

  describe('onChanged with external watching enabled', () => {
    const nextChange = (
      watchingStorage: NextcloudMirrorTodoTxtStorage,
    ): Promise<string | undefined> =>
      new Promise((resolve) => {
        const listener: TodoTxtChangeListener = (content) => {
          unsubscribe();
          resolve(content);
        };
        const unsubscribe = watchingStorage.onChanged(listener);
      });

    it('emits the new content when the mirror updates the local file', async () => {
      const watchingStorage = new NextcloudMirrorTodoTxtStorage(
        mockNextcloudFileMirrorService,
        localFilePath,
        true,
      );
      const changed = nextChange(watchingStorage);

      await writeFile(localFilePath, 'pulled from server', 'utf8');

      await expect(changed).resolves.toBe('pulled from server');
    });

    it('emits undefined when the local file is removed', async () => {
      await writeFile(localFilePath, 'initial', 'utf8');
      const watchingStorage = new NextcloudMirrorTodoTxtStorage(
        mockNextcloudFileMirrorService,
        localFilePath,
        true,
      );
      const changed = nextChange(watchingStorage);

      await rm(localFilePath);

      await expect(changed).resolves.toBeUndefined();
    });

    it('ignores changes to sibling files in the mirror directory', async () => {
      const watchingStorage = new NextcloudMirrorTodoTxtStorage(
        mockNextcloudFileMirrorService,
        localFilePath,
        true,
      );
      const listener = jest.fn();
      const unsubscribe = watchingStorage.onChanged(listener);

      await writeFile(join(dir, 'other.txt'), 'unrelated', 'utf8');
      await sleep(150);
      unsubscribe();

      expect(listener).not.toHaveBeenCalled();
    });
  });

  describe('createInstance', () => {
    it('builds the mirror service from the connection and returns an adapter', () => {
      jest
        .mocked(NextcloudFileMirrorService.create)
        .mockReturnValue(mockNextcloudFileMirrorService);

      const instance = NextcloudMirrorTodoTxtStorage.createInstance(
        { baseUrl: 'https://cloud.example.com', username: 'alice', appPassword: 'secret' },
        localFilePath,
      );

      expect(NextcloudFileMirrorService.create).toHaveBeenCalledWith(
        'https://cloud.example.com',
        'alice',
        'secret',
      );
      expect(instance).toBeInstanceOf(NextcloudMirrorTodoTxtStorage);
    });
  });
});
