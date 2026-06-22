/**
 * Connection details for a Nextcloud instance, used to build the underlying
 * `NextcloudFileService`.
 */
export type NextcloudConnection = {
  /** Base URL of the Nextcloud instance, e.g. `https://cloud.example.com`. */
  baseUrl: string;
  /** Nextcloud user the file belongs to. */
  username: string;
  /** App password (or token) for the user — never the account password. */
  appPassword: string;
};
