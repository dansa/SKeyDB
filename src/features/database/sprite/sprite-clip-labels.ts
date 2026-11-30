const clipLabels = new Map([
  ['Attack', 'Strike'],
  ['Defence', 'Defense'],
  ['Exalt', 'Rouse'],
  ['ExSkill', 'Exalt'],
  ['ExSkill_start', 'Exalt Start'],
  ['ExSkill_loop', 'Exalt Loop'],
  ['ExSkill_end', 'Exalt End'],
  ['PVPAttack', 'Traphase Attack'],
  ['PVPDefence', 'Traphase Defense'],
  ['Spceial1', 'Special 1'],
])

export function getSpriteClipLabel(name: string, availableClips: readonly string[]): string {
  const numbered = /^(Attack|Defence|Exalt|ExSkill)(\d*)$/.exec(name)
  if (numbered) {
    const [, family, number] = numbered
    const label = clipLabels.get(family) ?? family
    if (number) return `${label} ${number}`
    const hasVariant = availableClips.some(
      (clip) => clip.startsWith(family) && /^\d+$/.test(clip.slice(family.length)),
    )
    return hasVariant && !availableClips.includes(`${family}1`) ? `${label} 1` : label
  }

  const label = clipLabels.get(name)
  if (label) return label

  const variant = /^(Skill|Special)(\d+)_(\d+)$/.exec(name)
  if (variant) return `${variant[1]} ${variant[2]}-${variant[3]}`

  return name
    .replaceAll('_', ' ')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-z])([A-Z0-9])/g, '$1 $2')
}
