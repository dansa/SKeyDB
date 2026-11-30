import {safeStorageRead, safeStorageWrite, type StorageLike} from '@/domain/storage'

export const BUILDER_V2_DEFAULT_KEY = 'skeydb.builderV2Beta.default.v1'

export function isBuilderV2Default(storage: StorageLike | null): boolean {
  return safeStorageRead(storage, BUILDER_V2_DEFAULT_KEY) === '1'
}

export function setBuilderV2Default(storage: StorageLike | null, enabled: boolean): boolean {
  return safeStorageWrite(storage, BUILDER_V2_DEFAULT_KEY, enabled ? '1' : '0')
}
