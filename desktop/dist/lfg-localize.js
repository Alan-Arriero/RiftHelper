// Translate interface labels only. Player messages and names are left untouched.
(() => {
  const en = {
    'Equipo': 'Team', 'Perfil': 'Profile', 'EL PUNTO DE ENCUENTRO DE LA GRIETA': 'THE RIFT MEETING POINT',
    'Tu próxima partida': 'Your next match', 'empieza': 'starts', 'aquí.': 'here.',
    'Encuentra tu dúo, completa tu equipo y entra a la Grieta con gente que juega a tu ritmo.': 'Find your duo, complete your team and enter the Rift with players who match your pace.',
    'jugadores buscando': 'players looking', '＋ Crear publicación': '＋ Create post',
    'Buscando compañero de DuoQ': 'Looking for a DuoQ partner', 'Posiciones de la Grieta': 'Rift positions',
    'Aún no hay búsquedas por aquí': 'No searches here yet',
    'Abre la cola y crea la primera publicación para encontrar compañeros.': 'Create the first post to find teammates.',
    'AJUSTES DE PERFIL': 'PROFILE SETTINGS', 'Tu perfil, a tu manera.': 'Your profile, your way.',
    'Configura tus idiomas para encontrar compañeros con los que comunicarte.': 'Set your languages to find teammates you can communicate with.',
    'Idioma de la página': 'Page language', 'Idiomas que hablas': 'Languages you speak', 'Guardar perfil': 'Save profile',
    'Encuentra tu dúo': 'Find your duo', 'Elige tu posición, campeones favoritos y preferencias.': 'Choose your position, champions and preferences.',
    'Tu posición': 'Your position', 'Posición del compañero que buscas': 'Preferred partner position',
    'Campeones que jugarás': 'Champions you will play', 'Campeones para tu dúo': 'Champions for your duo',
    'Mensaje': 'Message', 'Voice chat': 'Voice chat', 'Publicar': 'Publish', 'Cancelar': 'Cancel',
    'Forma tu equipo': 'Build your team', 'para la': 'for the', 'Grieta.': 'Rift.',
    'Elige la cola y encuentra jugadores para completar tu party.': 'Choose a queue and find players to complete your party.',
    'Discord sin conectar': 'Discord not connected', 'Conectar Discord': 'Connect Discord', 'Desconectar': 'Disconnect',
    'Al enlazarlo, tu perfil aparecerá en tus publicaciones.': 'Link Discord to display your profile on your posts.',
    'Jugará': 'Will play', 'Busca para su dúo': 'Looking for their duo to play', 'Cualquiera': 'Any',
    'Jungla': 'Jungle', 'Línea superior': 'Top lane', 'Línea central': 'Mid lane', 'Tirador': 'Marksman', 'Soporte': 'Support',
    'Abrir perfil para escribir en Discord ↗': 'Open Discord profile ↗', 'Perfil de cuenta · placeholder': 'Account profile · placeholder',
    'League of Legends es una marca de Riot Games, Inc. RiftHelper no está afiliado con Riot Games.': 'League of Legends is a trademark of Riot Games, Inc. RiftHelper is not affiliated with Riot Games.',
  }
  const originals = new WeakMap()
  const translate = () => {
    const lang = localStorage.getItem('riftqPageLanguage') || 'en'
    document.documentElement.lang = lang
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    let node
    while ((node = walker.nextNode())) {
      if (node.parentElement?.closest('script,style,textarea,input,.post p,.champion-mini,.discord-header-name,.language-chip,.account-name')) continue
      if (!originals.has(node)) originals.set(node, node.nodeValue)
      const original = originals.get(node)
      const trimmed = original.trim()
      let translated = en[trimmed]
      if (/^\d+ publicaciones?$/.test(trimmed)) translated = trimmed.replace(/publicaciones?/, Number.parseInt(trimmed) === 1 ? 'post' : 'posts')
      if (/^Busca compañero /.test(trimmed)) translated = trimmed.replace('Busca compañero ', 'Looking for ')
      if (/^Juega /.test(trimmed)) translated = trimmed.replace('Juega ', 'Plays ')
      if (/^Buscando equipo/.test(trimmed)) translated = trimmed.replace('Buscando equipo', 'Looking for a team')
      const value = lang === 'es' || !translated ? original : original.replace(trimmed, translated)
      if (node.nodeValue !== value) node.nodeValue = value
    }
    const placeholders = { 'Buscar por campeón o mensaje…': 'Search by champion or message…', 'Busca un campeón…': 'Search champions…' }
    document.querySelectorAll('[placeholder]').forEach(el => {
      const original = el.dataset.originalPlaceholder || el.getAttribute('placeholder')
      el.dataset.originalPlaceholder = original
      el.setAttribute('placeholder', lang === 'es' ? original : placeholders[original] || original)
    })
  }
  let scheduled = false
  const schedule = () => {
    if (scheduled) return
    scheduled = true
    requestAnimationFrame(() => { scheduled = false; translate() })
  }
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true })
  window.addEventListener('message', event => {
    if (event.origin !== location.origin || event.data?.type !== 'rifthelper-language') return
    localStorage.setItem('riftqPageLanguage', event.data.lang)
    const select = document.querySelector('#pageLanguage')
    if (select) select.value = event.data.lang
    schedule()
  })
  document.querySelector('#pageLanguage')?.addEventListener('change', schedule)
  schedule()

  if (new URLSearchParams(location.search).has('desktop')) {
    const openWeb = () => window.parent.postMessage({ type: 'rifthelper-open-lfg' }, location.origin)
    const connect = document.querySelector('.discord-connect')
    if (connect) connect.onclick = openWeb
    const notice = document.createElement('button')
    notice.type = 'button'
    notice.className = 'desktop-lfg-link'
    notice.textContent = 'Open LFG in browser to link Discord and publish ↗'
    notice.style.cssText = 'display:block;margin:10px auto 0;padding:9px 14px;border:1px solid #388a9b;border-radius:9px;background:#102234;color:#a8f4ff;font:700 12px system-ui;cursor:pointer'
    notice.onclick = openWeb
    document.querySelector('.topbar')?.after(notice)
    document.querySelector('#openCreate')?.addEventListener('click', event => {
      event.preventDefault()
      event.stopImmediatePropagation()
      openWeb()
    }, true)
  }
})()
