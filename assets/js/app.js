// 화면을 옮길 때 본문만 바꿔 끼워서 블랙홀이 끊기지 않게 한다. 실패하면 평범한 링크로 동작한다.
const $ = (s, from = document) => from.querySelector(s), $$ = (s, from = document) => [...from.querySelectorAll(s)]
const still = matchMedia('(prefers-reduced-motion: reduce)').matches
const version = new URL(import.meta.url).search
const FIRST = 12 // 노트를 한 번에 펼치는 수
const MIN_TOPIC = 3 // 글이 이보다 적은 주제는 '기타'로 묶는다

let space = null, here = location.pathname, turn = 0, moved = false
const view = () => document.body.dataset.view
// 노트 글이면 은하에서 그 글의 별. 주제가 천체의 종류와 색을 정한다(붉은 별 0에서 푸른 별 1까지).
const SUN = 0, CRADLE = 1, SHROUD = 2, BEACON = 3, GIANT = 4, PAIR = 5 // 항성, 어린 별, 백색왜성, 펄서, 적색거성, 쌍성
const SORT = { Java: [GIANT, .07], Spring: [SHROUD, .5], React: [BEACON, .95], MySQL: [CRADLE, .4], JavaScript: [PAIR, .42], CSS: [SUN, .9], JPA: [SUN, .34], HTML: [SUN, .08], Git: [SUN, .14], TypeScript: [SUN, .72] }
const note = (from = document) => { const d = $('article[data-star]', from)?.dataset; if (!d) return null; const [kind, heat] = SORT[d.topic] ?? [SUN, .55]; return { i: +d.star, n: +d.stars, kind, heat } }
const place = (from, v) => (v === 'notes' ? 'galaxy' : note(from) ? 'star' : 'hole')

// ── 화면마다 하는 일 ──
function notes() {
  const list = $('#list'), topics = $('#topics')
  topics.hidden = !list; if (!list) return topics.replaceChildren()
  const rows = list.rows ??= $$('.row', list), count = {}, q = new URLSearchParams(location.search)
  for (const r of rows) count[r.dataset.topic] = (count[r.dataset.topic] || 0) + 1
  const of = (r) => (count[r.dataset.topic] >= MIN_TOPIC ? r.dataset.topic : '기타'), sum = {}
  for (const r of rows) sum[of(r)] = (sum[of(r)] || 0) + 1
  const names = Object.keys(sum).filter((t) => t !== '기타').sort((a, b) => sum[b] - sum[a]); if (sum.기타) names.push('기타')
  const asked = q.get('topic')
  let topic = names.includes(asked) ? asked : count[asked] ? '기타' : null, first = q.get('order') === 'first', shown = history.state?.shown || FIRST

  const total = rows.length, seat = new Map(rows.map((r, i) => [r, total - 1 - i])) // 별은 오래된 글부터 센다
  const shine = (over = -1, turn = true) => space?.notes(total, topic ? rows.map((r) => of(r) === topic).reverse() : null, over, turn)
  list.shine = shine
  list.over = (r) => shine(r ? seat.get(r) : -1)

  const chips = [null, ...names].map((t) => {
    const b = document.createElement('button'), n = document.createElement('small')
    b.type = 'button'; b.textContent = t || '전체'; n.textContent = t ? sum[t] : rows.length; b.append(n)
    b.onclick = () => { topic = t; shown = FIRST; draw(true); scrollTo(0, 0) }
    b.dataset.topic = t || ''
    return b
  })
  topics.replaceChildren(...chips)
  list.classList.add('dated')
  const order = $('#order'), more = $('#more')
  order.hidden = false
  order.onclick = () => { first = !first; shown = FIRST; draw(true) }
  more.onclick = () => { const next = shown; shown += FIRST; draw(true); $$('.row', list)[next]?.focus({ preventScroll: true }) }

  function draw(save) {
    const pick = rows.filter((r) => !topic || of(r) === topic), sorted = first ? pick.slice().reverse() : pick
    let last = ''
    list.replaceChildren(...sorted.slice(0, shown).flatMap((r) => { // 날짜는 바뀔 때 한 번만 쓴다
      const at = $('time', r).dateTime; if (at === last) return [r]
      const h = document.createElement('h2'), [y, m, d] = at.split('-').map(Number); last = at
      h.textContent = `${y === new Date().getFullYear() ? '' : y + '년 '}${m}월 ${d}일`
      return [h, r]
    }))
    for (const b of chips) b.setAttribute('aria-pressed', b.dataset.topic === (topic || ''))
    const on = chips[names.indexOf(topic) + 1].getBoundingClientRect(), bar = topics.getBoundingClientRect()
    topics.scrollLeft += on.left + on.width / 2 - bar.left - bar.width / 2 // 휴대폰에서는 고른 주제가 보이게 민다
    order.textContent = first ? '최신순으로' : '처음부터'
    more.hidden = sorted.length <= shown
    shine()
    if (!save) return
    const p = new URLSearchParams(); if (topic) p.set('topic', topic); if (first) p.set('order', 'first')
    history.replaceState({ ...history.state, shown }, '', location.pathname + (p.size ? '?' + p : ''))
  }
  draw(false)
}

let watch = null
function contents() {
  watch?.disconnect(); watch = null
  const toc = $('#toc'), heads = view() === 'post' ? $$('article h2[id]') : []
  toc.hidden = !heads.length
  toc.replaceChildren(...heads.map((h) => { const a = document.createElement('a'); a.href = '#' + encodeURIComponent(h.id); a.textContent = h.textContent; return a }))
  if (!heads.length) return
  watch = new IntersectionObserver(() => {
    const now = heads.filter((h) => h.getBoundingClientRect().top < innerHeight * .3).pop()
    heads.forEach((h, i) => toc.children[i].classList.toggle('on', h === now))
  }, { rootMargin: '0px 0px -70% 0px', threshold: [0, 1] })
  heads.forEach((h) => watch.observe(h))
}

let mermaid = null, drawn = 0
// 화면 색에 맞춘 다이어그램 색. 글에서 직접 지정한 색은 그대로 둔다.
const PAINT = {
  darkMode: true, background: '#09090a', fontSize: '15px', textColor: '#d8d4ce', titleColor: '#eeebe6', lineColor: '#8f877e',
  primaryColor: '#1d1814', primaryTextColor: '#eeebe6', primaryBorderColor: '#a8693c', secondaryColor: '#161b24', secondaryTextColor: '#dfe7f7', secondaryBorderColor: '#5f7396', tertiaryColor: '#131211', tertiaryTextColor: '#d8d4ce', tertiaryBorderColor: '#3d3833',
  mainBkg: '#1d1814', nodeBorder: '#a8693c', clusterBkg: '#111010', clusterBorder: '#3d3833', edgeLabelBackground: '#151312', defaultLinkColor: '#8f877e',
  actorBkg: '#1d1814', actorBorder: '#a8693c', actorTextColor: '#eeebe6', actorLineColor: '#4a443e', signalColor: '#a29d96', signalTextColor: '#d8d4ce', labelBoxBkgColor: '#161b24', labelBoxBorderColor: '#5f7396', labelTextColor: '#dfe7f7', loopTextColor: '#d8d4ce', noteBkgColor: '#161b24', noteBorderColor: '#5f7396', noteTextColor: '#dfe7f7', activationBkgColor: '#4a3322', activationBorderColor: '#a8693c', sequenceNumberColor: '#09090a',
  sectionBkgColor: '#141210', altSectionBkgColor: '#0d0c0c', sectionBkgColor2: '#141210', gridColor: '#3d3833', taskBkgColor: '#4a3322', taskBorderColor: '#a8693c', taskTextColor: '#eeebe6', taskTextLightColor: '#eeebe6', taskTextDarkColor: '#eeebe6', taskTextOutsideColor: '#d8d4ce', activeTaskBkgColor: '#26354f', activeTaskBorderColor: '#7f97c4', doneTaskBkgColor: '#2a2725', doneTaskBorderColor: '#57514b', critBkgColor: '#5a2a1c', critBorderColor: '#d9663c', todayLineColor: '#ffa05c',
  labelColor: '#eeebe6', altBackground: '#131211', stateLabelColor: '#eeebe6', transitionColor: '#8f877e', transitionLabelColor: '#d8d4ce', specialStateColor: '#a8693c', attributeBackgroundColorOdd: '#151312', attributeBackgroundColorEven: '#1d1a17', classText: '#eeebe6',
  git0: '#d98348', git1: '#7f97c4', git2: '#c9b48f', git3: '#8fa58a', gitBranchLabel0: '#09090a', gitBranchLabel1: '#09090a', gitBranchLabel2: '#09090a', gitBranchLabel3: '#09090a', commitLabelColor: '#d8d4ce', commitLabelBackground: '#151312', tagLabelColor: '#dfe7f7', tagLabelBackground: '#161b24', tagLabelBorder: '#5f7396',
}
// 다이어그램 문법과 부딪히는 글자(\"와 메시지 속 세미콜론, #)를 바꿔 넣는다. 글 원문은 그대로 둔다.
const tidy = (t) => { t = t.replace(/\\"/g, '#quot;'); return /^\s*sequenceDiagram/.test(t) ? t.replace(/(#\w+;)|;(?=\S)|#/g, (c, kept) => kept || (c === '#' ? '#35;' : '#59;')) : t }
async function diagrams(mine) {
  const codes = $$('code.language-mermaid'); if (!codes.length) return
  try {
    mermaid ??= new Promise((ok, no) => {
      const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/mermaid@10.9.1/dist/mermaid.min.js'; s.onerror = no
      s.onload = () => { window.mermaid.initialize({ startOnLoad: false, theme: 'base', themeVariables: PAINT, fontFamily: '"Pretendard Variable", Pretendard, sans-serif' }); ok(window.mermaid) }
      document.head.append(s)
    })
    // 글꼴이 오기 전에 재면 글자가 칸 밖으로 잘린다.
    const [m] = await Promise.all([mermaid, document.fonts.load('16px "Pretendard Variable"', codes.map((c) => c.textContent).join('')).catch(() => {})])
    for (const code of codes) {
      if (mine !== turn) return
      const host = code.closest('div.language-mermaid') || code.closest('pre'), box = document.createElement('div')
      try { box.innerHTML = (await m.render('diagram' + drawn++, tidy(code.textContent))).svg } catch (e) { console.warn(e); continue } // 못 그리면 원문을 남긴다
      box.className = 'diagram'; host.replaceWith(box)
      const svg = $('svg', box), full = parseFloat(svg.style.maxWidth)
      if (full) svg.style.minWidth = full * .8 + 'px' // 좁은 화면에서는 읽을 수 있는 크기로 두고 옆으로 민다
    }
    if (mine === turn && !moved) land() // 그림 때문에 밀린 만큼 다시 맞춘다
  } catch { mermaid = null }
}

function comments() {
  const box = $('#comments'); if (!box) return
  new IntersectionObserver((seen, eye) => {
    if (!seen.some((e) => e.isIntersecting) || !box.isConnected) return
    eye.disconnect()
    const s = document.createElement('script'), { repo, term, label, theme } = box.dataset
    s.src = 'https://utteranc.es/client.js'; s.async = true; s.crossOrigin = 'anonymous'
    for (const [k, v] of Object.entries({ repo, label, theme, 'issue-term': term })) s.setAttribute(k, v)
    box.append(s)
  }, { rootMargin: '600px' }).observe(box)
}

// 은하의 별을 가리키면 글 제목이 나오고, 누르면 열린다
const tip = document.createElement('div')
tip.id = 'tip'; tip.hidden = true; tip.setAttribute('aria-hidden', 'true'); document.body.append(tip)
let held = -1
function point(e) {
  const list = $('#list'), free = e.pointerType === 'mouse' && list?.rows && !e.target.closest?.('main, nav'), i = free && space ? space.pick(e.clientX / innerWidth, e.clientY / innerHeight) : -1
  if (i === held) return
  held = i; document.documentElement.classList.toggle('star', i >= 0)
  tip.hidden = i < 0
  if (i >= 0 || free) list?.shine?.(i, false)
  if (i < 0) return
  tip.textContent = $('strong', list.rows[list.rows.length - 1 - i]).textContent
  const [x, y] = space.where(i), left = x * innerWidth, wide = tip.offsetWidth
  tip.style.left = Math.max(12, Math.min(innerWidth - wide - 12, left - wide / 2)) + 'px'; tip.style.top = y * innerHeight + (y > .15 ? -48 : 20) + 'px'
}
addEventListener('pointermove', point, { passive: true })
// 목록의 글을 가리키거나 키보드로 고르면 그 글의 별이 밝아진다
for (const type of ['pointerover', 'focusin']) addEventListener(type, (e) => { const r = e.target.closest?.('#list .row'); if (r && r !== e.relatedTarget?.closest?.('.row')) $('#list').over?.(r) })
for (const type of ['pointerout', 'focusout']) addEventListener(type, (e) => { const r = e.target.closest?.('#list .row'); if (r && r !== e.relatedTarget?.closest?.('.row')) $('#list')?.over?.(null) })
let press = [0, 0]
addEventListener('pointerdown', (e) => { press = [e.clientX, e.clientY] })
addEventListener('click', (e) => { if (held >= 0 && Math.hypot(e.clientX - press[0], e.clientY - press[1]) < 6 && !e.target.closest('main, nav')) { const { rows } = $('#list'); visit(new URL(rows[rows.length - 1 - held].href), true) } })

function day() {
  const el = $('#day')
  const kst = Math.floor((Date.now() + 9 * 36e5) / 864e5), n = kst - Date.parse(el.dataset.start) / 864e5 + 1, all = +el.dataset.days
  if (n < 1 || n > all) return
  el.textContent = `부트캠프 ${n}일째`; el.hidden = false
}

function mark() {
  const kind = view() === 'post' ? ($('article').dataset.kind === 'project' ? 'projects' : 'notes') : view()
  for (const a of $$('nav > a[data-for]')) { if (a.dataset.for === kind) a.setAttribute('aria-current', view() === 'post' ? 'true' : 'page'); else a.removeAttribute('aria-current') }
}

function land() {
  const target = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)))
  if (history.state?.y != null) scrollTo(0, history.state.y); else if (target) target.scrollIntoView(); else scrollTo(0, 0)
}

function open() {
  moved = false; mark(); notes(); contents(); land(); comments(); diagrams(turn)
}

// ── 화면 옮기기 ──
const pages = new Map()
function load(url) {
  const key = url.pathname
  if (!pages.has(key)) {
    pages.set(key, fetch(key).then((r) => { if (!r.ok || !r.headers.get('content-type')?.includes('html')) throw new Error(r.status); return r.text() }))
    pages.get(key).catch(() => pages.delete(key))
  }
  return pages.get(key)
}
const keep = () => history.replaceState({ ...history.state, y: scrollY }, '')

async function visit(url, push) {
  const mine = ++turn
  let next
  try {
    next = new DOMParser().parseFromString(await load(url), 'text/html')
    if (mine !== turn) return // 그사이 다른 곳을 눌렀다
    if (!$('main[data-view]', next)) throw new Error('다른 틀의 페이지')
  } catch { if (mine === turn) { if (push) location.href = url; else location.reload() } return }
  if (push) keep()
  document.title = next.title
  // 댓글 도구와 공유 기능이 지금 글의 주소와 설명을 읽도록 함께 바꾼다
  const about = 'link[rel=canonical], meta[name=description], meta[property^="og:"], meta[property^="article:"]'
  $$(about, document.head).forEach((el) => el.remove()); document.head.append(...$$(about, next.head).map((el) => document.adoptNode(el)))
  if (push) history.pushState({}, '', url)
  here = url.pathname
  const main = document.adoptNode($('main', next))
  // 은하와 블랙홀 사이를 뛰어넘을 때는 그 모습이 먼저 보이고 글은 한 박자 늦게 나온다
  main.classList.toggle('leap', !!space && !canvas.hidden && place(document, view()) !== place(main, main.dataset.view))
  $('main').replaceWith(main)
  document.body.dataset.view = main.dataset.view
  held = -1; tip.hidden = true; document.documentElement.classList.remove('star')
  space?.go(view(), { note: note() })
  open()
  if (push) main.focus({ preventScroll: true })
}

const inside = (a) => a && a.origin === location.origin && !a.target && !a.hasAttribute('download') && /(\/|\.html)$/.test(a.pathname) && a.pathname.startsWith($('nav .name').pathname)
addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href]')
  if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !inside(a)) return
  if (a.pathname === location.pathname && a.hash) { keep(); return } // 글 안의 목차는 브라우저에 맡긴다
  e.preventDefault()
  if (a.href === location.href) return scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' })
  visit(new URL(a.href), true)
})
addEventListener('pointerover', (e) => { const a = e.target.closest?.('a[href]'); if (e.pointerType === 'mouse' && inside(a) && a.pathname !== here) load(new URL(a.href)).catch(() => {}) })
addEventListener('popstate', () => { if (location.pathname === here) { if (view() === 'notes') notes(); land() } else visit(new URL(location.href), false) })
history.scrollRestoration = 'manual'
let saving = 0
addEventListener('scroll', () => { clearTimeout(saving); const at = here; saving = setTimeout(() => { if (at === location.pathname && at === here) keep() }, 150) }, { passive: true })
for (const type of ['wheel', 'touchmove', 'keydown', 'pointerdown']) addEventListener(type, () => { moved = true }, { passive: true })

day(); open()

// ── 블랙홀 ── 글을 먼저 보여주고 나중에 붙인다.
const canvas = $('#space')
// 그래픽을 쓸 수 없으면 멈춘 그림으로 대신한다
const flat = () => { canvas.hidden = true; document.documentElement.classList.add('flat') }
canvas.addEventListener('space-lost', flat)
import('./space.js' + version).then(({ createSpace }) => {
  space = createSpace(canvas, { still, textEdge: () => Math.min(.92, $('main').getBoundingClientRect().right / innerWidth) })
  if (!space) return flat()
  let intro = false
  try { intro = view() === 'home' && !sessionStorage.getItem('seen'); sessionStorage.setItem('seen', '1') } catch {}
  space.go(view(), { intro, note: note() })
  $('#list')?.shine?.()
  setTimeout(() => space.prepare(), intro ? 4500 : 1500)
}).catch((e) => { console.warn(e); flat() })
