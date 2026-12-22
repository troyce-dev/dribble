import { h, mount, toast } from './dom';
import { store, displayName, levelFor, levelTitle, AVATARS, streak } from '../core/storage';
import { AGE_LABELS, PRESETS, type AgeGroup } from '../core/kids';
import { home, settings } from './screens';

/** Inline "add player" form; calls `after` once a profile is created. */
export function addPlayerForm(after: () => void) {
  let open = false;
  const box = h('div');
  const render = () => {
    if (!open) { box.replaceChildren(h('button.btn.ghost', { onClick: () => { open = true; render(); } }, '+ Add player')); return; }
    const name = h('input', { placeholder: 'Player name', maxlength: 20 }) as HTMLInputElement;
    let hand: 'left' | 'right' = 'right';
    let age: AgeGroup | null = null;
    let ft = 5, inch = 10;
    const ages = h('div.chips');
    const hands = h('div.chips');
    const rh = () => hands.replaceChildren(...(['right', 'left'] as const).map((v) => h(`button.chip${hand === v ? '.on' : ''}`, { onClick: () => { hand = v; rh(); } }, v === 'right' ? 'Right-handed' : 'Left-handed')));
    rh();
    const ftSel = h<'select'>('select', { onChange: (e: Event) => (ft = +(e.target as HTMLSelectElement).value) }, ...[3, 4, 5, 6, 7].map((v) => h('option', { value: v, selected: v === ft || undefined }, `${v} ft`)));
    const inSel = h<'select'>('select', { onChange: (e: Event) => (inch = +(e.target as HTMLSelectElement).value) }, ...Array.from({ length: 12 }, (_, v) => h('option', { value: v, selected: v === inch || undefined }, `${v} in`)));
    const ra = () => ages.replaceChildren(...AGE_LABELS.map(([v, l]) => h(`button.chip${age === v ? '.on' : ''}`, { onClick: () => {
      age = v;
      ft = Math.floor(PRESETS[v].heightIn / 12); inch = PRESETS[v].heightIn % 12;
      ftSel.value = String(ft); inSel.value = String(inch);
      ra();
    } }, l)));
    ra();
    box.replaceChildren(h('div.card', {},
      h('h3', {}, 'New player'),
      h('div.field', {}, h('label', {}, 'Name'), name),
      h('div.field', {}, h('label', {}, 'Age (younger players get Kid Mode)'), ages),
      h('div.field', {}, h('label', {}, 'Height'), h('div.row', {}, ftSel, inSel)),
      h('div.field', {}, h('label', {}, 'Strong hand'), hands),
      h('div.grid2', {},
        h('button.btn.ghost', { onClick: () => { open = false; render(); } }, 'Cancel'),
        h('button.btn', { onClick: () => {
          const n = name.value.trim();
          if (!n) return toast('Enter a name');
          if (!age) return toast('Pick an age');
          if (store.profiles.some((p) => displayName(p).toLowerCase() === n.toLowerCase())) return toast('That name is taken');
          store.addProfile(n, { ...PRESETS[age], ageGroup: age, hand, heightIn: ft * 12 + inch });
          toast(`${n} added`);
          after();
        } }, 'Add')),
    ));
    name.focus();
  };
  render();
  return box;
}

export function profilesScreen() {
  const activeId = store.data.id;
  mount(h('div.screen.nonav', {},
    h('button.back', { onClick: home }, '‹ Back'),
    h('h1', {}, 'Players'),
    h('p.mute', { style: { marginTop: 0 } }, 'Everyone gets their own stats, badges, level and settings. Tap a player to make them active.'),
    h('div.list', {}, ...store.profiles.map((p) => {
      const lv = levelFor(p.xp);
      const active = p.id === activeId;
      const avatar = h('button.avatar-btn', { title: 'Change avatar', onClick: (e: Event) => {
        e.stopPropagation();
        p.avatar = AVATARS[(AVATARS.indexOf(p.avatar) + 1) % AVATARS.length]; store.save(); profilesScreen();
      } }, p.avatar);
      return h('div.item.player', { style: { borderColor: active ? 'var(--accent)' : undefined, cursor: 'pointer' }, onClick: () => { store.setActive(p.id); toast(`${displayName(p)} is up`); home(); } },
        avatar,
        h('div.grow', {}, h('b', {}, displayName(p)), h('div.mute.small', {}, `Lv ${lv.level} ${levelTitle(lv.level)} · ${p.wins} wins · 🔥 ${streak(p.days)}`)),
        active ? h('span.pill', {}, 'Active') : null,
        h('button.chip', { onClick: (e: Event) => { e.stopPropagation(); store.setActive(p.id); settings(); } }, 'Edit'),
        store.profiles.length > 1 ? h('button.chip', { onClick: (e: Event) => {
          e.stopPropagation();
          if (confirm(`Delete ${displayName(p)} and all their stats?`)) { store.removeProfile(p.id); profilesScreen(); }
        } }, '🗑') : null,
      );
    })),
    h('div', { style: { marginTop: '14px' } }, addPlayerForm(profilesScreen)),
  ));
}
