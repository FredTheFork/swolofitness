// Keep the 414 × 868 device whole in any window, then hand the page to CSS.
const slot = document.getElementById('slot');
const device = document.querySelector('.device');

function fitDevice() {
  if (window.innerWidth <= 470) {
    slot.style.width = '';
    slot.style.height = '';
    device.style.transform = '';
    return;
  }
  const pad = 24;
  const scale = Math.min(
    1,
    (window.innerWidth - pad * 2) / 414,
    (window.innerHeight - pad * 2) / 868
  );
  slot.style.width = `${Math.round(414 * scale)}px`;
  slot.style.height = `${Math.round(868 * scale)}px`;
  device.style.transform = `scale(${scale})`;
  device.style.transformOrigin = 'top left';
}

fitDevice();
window.addEventListener('resize', fitDevice);

// Follow is the one live action in this direction study.
const follow = document.getElementById('follow');
follow.addEventListener('click', () => {
  const following = follow.classList.toggle('is-following');
  follow.textContent = following ? 'Following' : 'Follow';
});

// The header gains its hairline only once content passes beneath it.
const topbar = document.querySelector('.topbar');
const viewport = document.getElementById('viewport');
viewport.addEventListener('scroll', () => {
  topbar.classList.toggle('is-scrolled', viewport.scrollTop > 4);
}, { passive: true });

// Tabs are placeholders: show selection without pretending to load content.
document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((other) => {
      other.classList.remove('is-active');
      other.removeAttribute('aria-current');
    });
    tab.classList.add('is-active');
    tab.setAttribute('aria-current', 'page');
  });
});
