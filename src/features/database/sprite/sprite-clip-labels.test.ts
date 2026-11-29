import {expect, it} from 'vitest'

import {getSpriteClipLabel} from './sprite-clip-labels'

it.each([
  ['Exalt', 'Rouse'],
  ['ExSkill', 'Exalt'],
  ['ExSkill_start', 'Exalt Start'],
  ['ExSkill_loop', 'Exalt Loop'],
  ['ExSkill_end', 'Exalt End'],
  ['Special1', 'Special 1'],
  ['Special2', 'Special 2'],
  ['Special3', 'Special 3'],
  ['Spceial1', 'Special 1'],
  ['Special1_2', 'Special 1-2'],
  ['Skill1', 'Skill 1'],
  ['Skill1_3', 'Skill 1-3'],
  ['Skill2_2', 'Skill 2-2'],
  ['PVPExSkill', 'PVP Ex Skill'],
  ['StandUp', 'Stand Up'],
])('labels %s as %s', (name, label) => {
  expect(getSpriteClipLabel(name, [name])).toBe(label)
})

it.each([
  [
    ['Exalt', 'Exalt2', 'Exalt3'],
    ['Rouse 1', 'Rouse 2', 'Rouse 3'],
  ],
  [
    ['ExSkill', 'ExSkill2'],
    ['Exalt 1', 'Exalt 2'],
  ],
  [
    ['Attack', 'Attack2'],
    ['Strike 1', 'Strike 2'],
  ],
  [
    ['Defence', 'Defence2'],
    ['Defense 1', 'Defense 2'],
  ],
  [
    ['Exalt', 'Exalt1', 'Exalt2'],
    ['Rouse', 'Rouse 1', 'Rouse 2'],
  ],
  [
    ['ExSkill', 'ExSkill_start'],
    ['Exalt', 'Exalt Start'],
  ],
])('labels the variants in %j as %j', (names, labels) => {
  expect(names.map((name) => getSpriteClipLabel(name, names))).toEqual(labels)
})
