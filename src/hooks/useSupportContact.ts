import { useSyncExternalStore } from 'react';
import { PublicConfig, getPublicConfig, subscribePublicConfig } from '../banking/store';

/** System-wide support numbers maintained by the super administrator. */
export function useSupportContact(): PublicConfig {
  return useSyncExternalStore(subscribePublicConfig, getPublicConfig, getPublicConfig);
}
