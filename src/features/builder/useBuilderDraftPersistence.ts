import {useLayoutEffect, useRef} from 'react'

import type {StorageLike} from '@/domain/storage'
import {builderDraftStore, createDefaultBuilderDraft} from '@/stores/builderDraftStore'
import {collectionOwnershipStore} from '@/stores/collectionOwnershipStore'

import {loadBuilderDraft, saveBuilderDraft, type BuilderDraftPayload} from './builder-persistence'

const AUTOSAVE_DELAY_MS = 300

export function useBuilderDraftPersistence(
  storage: StorageLike | null,
  createInitialDraft: () => BuilderDraftPayload = createDefaultBuilderDraft,
) {
  const canAutosave = useRef(false)

  useLayoutEffect(() => {
    const persisted = loadBuilderDraft(storage)
    const draft =
      persisted.status === 'loaded' || persisted.status === 'loaded-legacy'
        ? persisted.draft
        : createInitialDraft()
    builderDraftStore.getState().hydrateBuilderDraft(draft)
    collectionOwnershipStore.getState().hydrate()
    canAutosave.current = persisted.status !== 'invalid-current'

    let pendingSave: number | undefined
    let hasPendingEdits = false
    const persist = () => {
      pendingSave = undefined
      hasPendingEdits = false
      const {teams, activeTeamId} = builderDraftStore.getState()
      const effectiveActiveTeamId = teams.some((team) => team.id === activeTeamId)
        ? activeTeamId
        : (teams[0]?.id ?? '')
      saveBuilderDraft(storage, {teams, activeTeamId: effectiveActiveTeamId})
    }
    const scheduleSave = () => {
      window.clearTimeout(pendingSave)
      pendingSave = window.setTimeout(persist, AUTOSAVE_DELAY_MS)
    }
    const unsubscribe = builderDraftStore.subscribe((current, previous) => {
      if (
        canAutosave.current &&
        (current.teams !== previous.teams || current.activeTeamId !== previous.activeTeamId)
      ) {
        hasPendingEdits = true
        scheduleSave()
      }
    })
    if (canAutosave.current) scheduleSave()

    return () => {
      unsubscribe()
      window.clearTimeout(pendingSave)
      // Commit pending edits before the next Builder route hydrates from storage.
      if (hasPendingEdits) persist()
    }
  }, [createInitialDraft, storage])

  return function enableAutosave() {
    canAutosave.current = true
  }
}
