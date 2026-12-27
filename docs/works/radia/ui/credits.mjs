const en=new URLSearchParams(location.search).get('lang')==='en';
if(en) {
  document.documentElement.lang='en';
  document.title='Sources & scope · RADIA';
  document.querySelector('.brand').href='./?lang=en';
  const toggle=document.getElementById('lang');
  toggle.href='?lang=zh';toggle.hreflang='zh-Hans';toggle.textContent='简体中文';
}
for(const link of document.querySelectorAll('a[href^="https:"]')){
  link.rel='noopener noreferrer';link.target='_blank';
}

