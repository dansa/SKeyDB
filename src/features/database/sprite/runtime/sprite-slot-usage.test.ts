import {
  AlphaTimeline,
  Animation,
  AttachmentTimeline,
  BoneData,
  RegionAttachment,
  SkeletonData,
  Skin,
  SlotData,
} from '@esotericsoftware/spine-core'
import {expect, it} from 'vitest'

import {collectVisibleSpriteSlots} from './sprite-slot-usage'

it('includes brief attachments and fades, and ignores attachments outside the sequence window', () => {
  const data = new SkeletonData()
  const bone = new BoneData(0, 'root', null)
  data.bones.push(bone)
  const skin = new Skin('default')
  data.defaultSkin = skin
  for (const [index, name] of ['body', 'flash', 'fade', 'unused'].entries()) {
    const slot = new SlotData(index, name, bone)
    skin.setAttachment(index, name, new RegionAttachment(name, name))
    data.slots.push(slot)
    if (name !== 'flash') slot.attachmentName = name
    if (name === 'fade' || name === 'unused') slot.color.a = 0
  }

  const flash = new AttachmentTimeline(3, 1)
  flash.setFrame(0, 0, null)
  flash.setFrame(1, 0.123, 'flash')
  flash.setFrame(2, 0.124, null)
  const fade = new AlphaTimeline(2, 0, 2)
  fade.setFrame(0, 0, 0)
  fade.setFrame(1, 1, 1)
  data.animations.push(new Animation('Idle', [], 1), new Animation('Skill', [flash, fade], 1))

  expect(collectVisibleSpriteSlots(data, 'Idle')).toEqual(new Set(['body']))
  expect(collectVisibleSpriteSlots(data, 'Skill')).toEqual(new Set(['body', 'flash', 'fade']))
  expect(
    collectVisibleSpriteSlots(data, 'Skill', {
      animation: 'Skill',
      duration: 0.25,
      clips: [{animation: 'Skill', start: 0, duration: 0.25, clipIn: 0.5, speed: 1, loop: false}],
      travelSupported: false,
    }),
  ).toEqual(new Set(['body', 'fade']))
})
