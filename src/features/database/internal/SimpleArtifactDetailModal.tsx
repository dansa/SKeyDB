import {useMemo} from 'react'

import {useStore} from 'zustand'

import type {DerivedSkillRecord} from '@/domain/awakener-source-schema'
import {getCovenantAssetById, getCovenantFullArtAssetById} from '@/domain/covenant-assets'
import type {Covenant} from '@/domain/covenants'
import type {CovenantFullRecord} from '@/domain/covenants-full'
import type {DatabaseAwakenerTab} from '@/domain/database-paths'
import {
  buildCovenantDatabaseDescriptionRecord,
  buildGlobalDatabaseReferenceLayer,
  buildPosseDatabaseDescriptionRecord,
} from '@/domain/global-database-reference-layer'
import {getPosseAssetById, getPosseFullArtAssetById} from '@/domain/posse-assets'
import type {Posse} from '@/domain/posses'
import type {PosseFullRecord} from '@/domain/posses-full'
import {buildPublicFormulaContext} from '@/domain/public-formula-context'
import type {DatabaseDetailResultNavigation} from '@/features/database/detail/database-detail-result-navigation'
import {DbDetailShell} from '@/features/database/detail/DbDetailShell'
import {
  PosseMeta,
  SimpleArtifactDetailBody,
} from '@/features/database/detail/SimpleArtifactDetailBody'
import {collectionOwnershipStore} from '@/stores/collectionOwnershipStore'

import {PossePreviewSettingsPanel} from './PossePreviewSettingsPanel'
import {useDatabaseDetailPreferences} from './useDatabaseDetailPreferences'
import {useDatabasePopoverController} from './useDatabasePopoverController'

interface PosseDetailModalProps {
  kind: 'posse'
  item: Posse
  fullData: PosseFullRecord
  navigation?: DatabaseDetailResultNavigation | null
  onClose: () => void
  onSelectAwakener?: (awakener: {id: string; name: string}, tab?: DatabaseAwakenerTab) => void
  ownerFormSkills?: DerivedSkillRecord[]
}

interface CovenantDetailModalProps {
  kind: 'covenant'
  item: Covenant
  fullData: CovenantFullRecord
  navigation?: DatabaseDetailResultNavigation | null
  onClose: () => void
  onSelectAwakener?: never
  ownerFormSkills?: never
}

type SimpleArtifactDetailModalProps = PosseDetailModalProps | CovenantDetailModalProps
export function SimpleArtifactDetailModal(props: SimpleArtifactDetailModalProps) {
  return <SimpleArtifactDetailModalInner key={props.item.id} {...props} />
}

function SimpleArtifactDetailModalInner({
  fullData,
  item,
  kind,
  navigation = null,
  onClose,
  onSelectAwakener,
  ownerFormSkills,
}: SimpleArtifactDetailModalProps) {
  const {preferences, updatePreferences, updateSharedPreferences} = useDatabaseDetailPreferences()
  const collectionOwnership = useStore(collectionOwnershipStore, (state) => state.ownership)
  const formulaContext = useMemo(
    () =>
      buildPublicFormulaContext({
        accountLevel: preferences.shared.accountLevel,
        collectionOwnership,
        possePreview: kind === 'posse' ? preferences.posse : undefined,
      }),
    [collectionOwnership, kind, preferences.posse, preferences.shared.accountLevel],
  )
  const descriptions = useMemo(() => {
    if (kind === 'posse') {
      const record = buildPosseDatabaseDescriptionRecord(fullData, formulaContext)
      return [{heading: 'Description', record, label: 'Posse'}]
    }

    return fullData.setEffects.map((effect) => {
      const record = buildCovenantDatabaseDescriptionRecord({
        id: `${fullData.id}:${effect.set.toString()}`,
        name: `${fullData.name} ${effect.set.toString()} Set`,
        descriptionTemplate: effect.descriptionTemplate,
        descriptionArgs: effect.descriptionArgs,
      })
      return {heading: `${effect.set.toString()} Set`, record, label: 'Covenant'}
    })
  }, [formulaContext, fullData, kind])
  const referenceLayer = useMemo(
    () =>
      buildGlobalDatabaseReferenceLayer({
        extraReferences: descriptions.map((entry) => ({record: entry.record, label: entry.label})),
        formulaContext,
        ownerFormSkills,
      }),
    [descriptions, formulaContext, ownerFormSkills],
  )
  const popoverController = useDatabasePopoverController({
    formulaContext,
    referenceLayer,
    showTagIcons: preferences.shared.showTagIcons,
  })
  const artAsset =
    kind === 'posse' ? getPosseFullArtAssetById(item.id) : getCovenantFullArtAssetById(item.id)
  const headerIconAsset =
    kind === 'posse' ? getPosseAssetById(item.id) : getCovenantAssetById(item.id)
  const fullArtAlt = `${item.name} full art`
  const preReleaseOwnerAwakenerId =
    kind === 'posse' ? (fullData.ownerAwakenerId ?? item.ownerAwakenerId) : undefined
  const meta = useMemo(
    () =>
      kind === 'posse' ? (
        <PosseMeta fullData={fullData} onSelectAwakener={onSelectAwakener} posse={item} />
      ) : null,
    [fullData, item, kind, onSelectAwakener],
  )

  return (
    <DbDetailShell
      artAsset={artAsset}
      fullArtAlt={fullArtAlt}
      itemName={item.name}
      kindLabel={kind}
      navigation={navigation}
      onClose={onClose}
      popoverController={popoverController}
      preferences={preferences}
      settingsContent={
        kind === 'posse' ? (
          <PossePreviewSettingsPanel
            onChange={(posse) => {
              updatePreferences({posse})
            }}
            settings={preferences.posse}
          />
        ) : null
      }
      showSideArtGradient={kind === 'posse'}
      sideArtClassName={kind === 'posse' ? 'object-cover' : 'object-contain p-2'}
      updateSharedPreferences={updateSharedPreferences}
    >
      {({openArtViewer}) => (
        <SimpleArtifactDetailBody
          descriptions={descriptions}
          formulaContext={formulaContext}
          headerIconAsset={headerIconAsset}
          headerIconClassName={`object-contain ${kind === 'covenant' ? 'scale-150' : ''}`}
          itemName={item.name}
          lore={fullData.lore}
          meta={meta}
          onOpenArtViewer={openArtViewer}
          ownerAwakenerId={preReleaseOwnerAwakenerId}
          referenceLayer={referenceLayer}
          showTagIcons={preferences.shared.showTagIcons}
          acquisitionSource={fullData.acquisitionSource}
        />
      )}
    </DbDetailShell>
  )
}
