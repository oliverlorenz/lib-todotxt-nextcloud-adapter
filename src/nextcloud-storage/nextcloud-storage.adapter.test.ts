import { NextcloudFileService } from '@oliverlorenz/lib-nextcloud';
import { mockReset } from 'jest-mock-extended';

import { NextcloudTodoTxtStorage } from './nextcloud-storage.adapter';
import { mockNextcloudFileService } from './nextcloud-storage.mocks';

jest.mock('@oliverlorenz/lib-nextcloud', () => ({
  NextcloudFileService: { create: jest.fn() },
}));

describe('NextcloudTodoTxtStorage', () => {
  const filePath = 'Documents/todo.txt';
  let storage: NextcloudTodoTxtStorage;

  beforeEach(() => {
    mockReset(mockNextcloudFileService);
    jest.mocked(NextcloudFileService.create).mockReset();
    storage = new NextcloudTodoTxtStorage(mockNextcloudFileService, filePath);
  });

  describe('read', () => {
    it('returns the downloaded file content as a UTF-8 string', async () => {
      mockNextcloudFileService.download.mockResolvedValue(Buffer.from('Call Mom', 'utf8'));

      await expect(storage.read()).resolves.toBe('Call Mom');
      expect(mockNextcloudFileService.download).toHaveBeenCalledWith(filePath);
    });

    it('returns undefined when the remote file does not exist (404)', async () => {
      mockNextcloudFileService.download.mockRejectedValue(
        Object.assign(new Error('Not Found'), { status: 404 }),
      );

      await expect(storage.read()).resolves.toBeUndefined();
    });

    it('rethrows errors that are not "not found"', async () => {
      mockNextcloudFileService.download.mockRejectedValue(
        Object.assign(new Error('Server Error'), { status: 500 }),
      );

      await expect(storage.read()).rejects.toThrow('Server Error');
    });

    it('rethrows non-object errors', async () => {
      mockNextcloudFileService.download.mockRejectedValue('boom');

      await expect(storage.read()).rejects.toBe('boom');
    });
  });

  describe('write', () => {
    it('uploads the content as a UTF-8 buffer', async () => {
      mockNextcloudFileService.upload.mockResolvedValue(true);

      await storage.write('Pay bills');

      expect(mockNextcloudFileService.upload).toHaveBeenCalledWith(
        filePath,
        Buffer.from('Pay bills', 'utf8'),
      );
    });

    it('throws when the upload reports failure', async () => {
      mockNextcloudFileService.upload.mockResolvedValue(false);

      await expect(storage.write('Pay bills')).rejects.toThrow('Failed to write');
    });
  });

  describe('onChanged', () => {
    it('notifies a subscribed listener with the content after a successful write', async () => {
      mockNextcloudFileService.upload.mockResolvedValue(true);
      const listener = jest.fn();
      storage.onChanged(listener);

      await storage.write('Pay bills');

      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener).toHaveBeenCalledWith('Pay bills');
    });

    it('notifies all subscribed listeners on write', async () => {
      mockNextcloudFileService.upload.mockResolvedValue(true);
      const first = jest.fn();
      const second = jest.fn();
      storage.onChanged(first);
      storage.onChanged(second);

      await storage.write('Pay bills');

      expect(first).toHaveBeenCalledWith('Pay bills');
      expect(second).toHaveBeenCalledWith('Pay bills');
    });

    it('stops notifying a listener after it unsubscribes', async () => {
      mockNextcloudFileService.upload.mockResolvedValue(true);
      const listener = jest.fn();
      const unsubscribe = storage.onChanged(listener);

      unsubscribe();
      await storage.write('Pay bills');

      expect(listener).not.toHaveBeenCalled();
    });

    it('does not notify when the write fails', async () => {
      mockNextcloudFileService.upload.mockResolvedValue(false);
      const listener = jest.fn();
      storage.onChanged(listener);

      await expect(storage.write('Pay bills')).rejects.toThrow('Failed to write');
      expect(listener).not.toHaveBeenCalled();
    });
  });

  describe('createInstance', () => {
    it('builds the file service from the connection and returns an adapter', () => {
      jest.mocked(NextcloudFileService.create).mockReturnValue(mockNextcloudFileService);

      const instance = NextcloudTodoTxtStorage.createInstance(
        { baseUrl: 'https://cloud.example.com', username: 'alice', appPassword: 'secret' },
        filePath,
      );

      expect(NextcloudFileService.create).toHaveBeenCalledWith(
        'https://cloud.example.com',
        'alice',
        'secret',
      );
      expect(instance).toBeInstanceOf(NextcloudTodoTxtStorage);
    });
  });
});
