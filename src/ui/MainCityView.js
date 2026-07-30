import { audio } from '../core/AudioManager.js';

const BUILDINGS = [
  { id: 'hall', icon: '', name: '名人堂', x:14.8, y:33.2, size:34 },
  { id: 'battle', icon: '', name: '游戏大厅', x:46.3, y:17.9, size:34 },
  { id: 'worldmap', icon: '', name: '野外冒险', x:70.9, y:17.6, size:34 },
  { id: 'quest', icon: '', name: '任务', x:86.6, y:19.5, size:40 },
  { id: 'smithy', icon: '', name: '铁匠铺', x:89.2, y:47.7, size:34 },
  { id: 'shop', icon: '', name: '商店', x:54.2, y:74.1, size:40 },
  { id: 'auction', icon: '', name: '拍卖行', x:88.5, y:68.7, size:34 },
  { id: 'guild', icon: '', name: '公会俱乐部', x:16.7, y:64.4, size:32 },
];

export class MainCityView {
  constructor(onNavigate) {
    this.onNavigate = onNavigate;
  }

  render(root) {
    root.innerHTML = `
      <div class="main-city" style="position:relative;width:100%;height:100%;overflow:hidden;display:flex;align-items:center;justify-content:center;">
        <div style="position:relative;width:min(100%,calc(100vh*1015/567));aspect-ratio:1015/567;max-height:100%;">
        <img src="/background/hallbackground.png" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;" alt="">
        <div style="position:absolute;inset:0;background:rgba(0,0,0,0.15);"></div>
        ${BUILDINGS.map(b => `
          <button class="city-btn" data-route="${b.id}"
            style="position:absolute;left:${b.x}%;top:${b.y}%;transform:translate(-50%,-50%);
                   background:none;border:none;color:#6BFF00;font-weight:900;font-size:${b.size}px;
                   cursor:pointer;text-shadow:0 0 6px #000,2px 2px 0 #000,-2px 2px 0 #000,2px -2px 0 #000,-2px -2px 0 #000;
                   white-space:nowrap;z-index:10;font-family:'Microsoft YaHei','PingFang SC',sans-serif;
                   letter-spacing:2px;transition:color 0.2s;"
            onmouseover="this.style.color='#8FFF33';"
            onmouseout="this.style.color='#6BFF00';"
          >${b.name}</button>
        `).join('')}
        <!-- 底部信息条 -->
        <div style="position:absolute;bottom:3%;left:3.2%;transform:translateX(-50%);color:#aaa;font-size:12px;z-index:5;">当前</div>
        <div style="position:absolute;bottom:3%;left:55.2%;transform:translateX(-50%);color:#f5d78c;font-size:12px;z-index:5;font-weight:700;">💎 钻石充值</div>
        <!-- SHOP标签 -->
        <div style="position:absolute;left:54%;top:67.5%;transform:translate(-50%,-50%);color:#f5d78c;font-size:10px;font-weight:700;z-index:5;">SHOP</div>
      </div>
      </div>
    `;

    root.querySelectorAll('.city-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        audio.playButton('mainCity');
        this.onNavigate(btn.dataset.route);
      });
    });
  }
}
