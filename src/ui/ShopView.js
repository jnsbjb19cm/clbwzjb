import { audio } from '../core/AudioManager.js';
import payData from '../data/pay.json';
import packData from '../data/tearPackageItem.json';

const TABS = [
  { id: 'recharge', label: '充值' },
  { id: 'pack', label: '卡牌包' },
  { id: 'item', label: '道具' },
];

const QUALITY_NAMES = { 1: '普通', 2: '优秀', 3: '精良', 4: '史诗', 5: '传说', 6: '逆天' };

// effect types: {type:'gold/gem/honor/exp/stamina',amount} | {type:'inventory',realId,count} | {type:'buff',key,val}
const SHOP_ITEMS = [
  { cat:'货币', name:'金币礼盒',     desc:'获得5,000金币',        price:5,  icon:'🎁', effect:{type:'gold',amount:5000} },
  { cat:'货币', name:'红钻礼盒',     desc:'获得10钻石',           price:15000, icon:'🎁', effect:{type:'gem',amount:10} },
  { cat:'货币', name:'荣誉礼盒',     desc:'获得5,000荣誉',        price:8000,  icon:'🎁', effect:{type:'honor',amount:5000} },
  { cat:'货币', name:'豪华金币箱',   desc:'获得20,000金币',       price:18000, icon:'🎁', effect:{type:'gold',amount:20000} },
  { cat:'货币', name:'超值钻石包',   desc:'获得50钻石',           price:65000, icon:'💎', effect:{type:'gem',amount:50} },
  { cat:'货币', name:'经验大礼包',   desc:'获得大量经验值',       price:5000,  icon:'🧪', effect:{type:'exp',amount:5000} },
  { cat:'货币', name:'体力药水·大',  desc:'恢复100点体力',        price:4000,  icon:'🧪', effect:{type:'stamina',amount:100} },

  { cat:'强化', name:'一级强化粉×30', desc:'用于强化1级卡牌',     price:5000,  icon:'✦', effect:{type:'inventory',realId:10001,count:30} },
  { cat:'强化', name:'二级强化粉×20', desc:'用于强化2级卡牌',     price:7000,  icon:'✦', effect:{type:'inventory',realId:10002,count:20} },
  { cat:'强化', name:'三级强化粉×15', desc:'用于强化3级卡牌',     price:10000, icon:'✦', effect:{type:'inventory',realId:10003,count:15} },
  { cat:'强化', name:'四级强化粉×10', desc:'用于强化4级卡牌',     price:15000, icon:'✦', effect:{type:'inventory',realId:10004,count:10} },
  { cat:'强化', name:'五级强化粉×6',  desc:'用于强化5级卡牌',     price:22000, icon:'✦', effect:{type:'inventory',realId:10005,count:6} },

  { cat:'材料', name:'低级宝石×10',  desc:'制作卡牌材料',         price:2000,  icon:'💎', effect:{type:'inventory',realId:30051,count:10} },
  { cat:'材料', name:'中级宝石×8',   desc:'制作卡牌材料',         price:4000,  icon:'💎', effect:{type:'inventory',realId:30052,count:8} },
  { cat:'材料', name:'高级宝石×5',   desc:'制作卡牌材料',         price:8000,  icon:'💎', effect:{type:'inventory',realId:30053,count:5} },
  { cat:'材料', name:'传说宝石×2',   desc:'制作卡牌材料',         price:15000, icon:'💎', effect:{type:'inventory',realId:30054,count:2} },
  { cat:'材料', name:'羊皮纸×25',    desc:'制作卡牌基础材料',     price:3500,  icon:'📜', effect:{type:'inventory',realId:30055,count:25} },
  { cat:'材料', name:'保护符×8',     desc:'制作失败不耗材料',     price:5000,  icon:'🛡️', effect:{type:'inventory',realId:31055,count:8} },
  { cat:'材料', name:'魔法粉尘×15',  desc:'特殊道具制作材料',     price:4500,  icon:'✨', effect:{type:'inventory',realId:17,count:15} },

  { cat:'功能', name:'洗练石(品质)',  desc:'使用后,选择一张需要洗练的卡牌,将其品质重新洗练',    price:25000, icon:'🔮', effect:{type:'inventory',realId:80,count:1} },
  { cat:'功能', name:'洗练石(属性)',  desc:'使用后,选择一张需要洗练的卡牌,为其随机分配星级',    price:18000, icon:'🎲', effect:{type:'inventory',realId:81,count:1} },
  { cat:'功能', name:'品质升阶石',   desc:'使用后,选择一张卡牌,将其品质提升一级',      price:50000, icon:'⬆️', effect:{type:'inventory',realId:82,count:1} },
  { cat:'功能', name:'逆天觉醒符',   desc:'使用后,选择一张卡牌,将其变为传说品质',   price:150000,icon:'🔥', effect:{type:'inventory',realId:83,count:1} },
  { cat:'功能', name:'技能书(攻击)',  desc:'使用后,选择一张卡牌,习得攻击技能',   price:12000, icon:'⚔️', effect:{type:'inventory',realId:84,count:1} },
  { cat:'功能', name:'技能书(防御)',  desc:'使用后,选择一张卡牌,习得防御技能',   price:12000, icon:'🛡️', effect:{type:'inventory',realId:85,count:1} },
  { cat:'功能', name:'技能书(辅助)',  desc:'使用后,选择一张卡牌,习得辅助技能',   price:12000, icon:'💊', effect:{type:'inventory',realId:86,count:1} },
  { cat:'功能', name:'技能遗忘卷轴',  desc:'使用后,将天赋树的技能遗忘，并重新分配天赋点',     price:8000,  icon:'📜', effect:{type:'inventory',realId:87,count:1} },
  { cat:'功能', name:'卡牌重置石',   desc:'使用后,选择一张卡牌,将其星级重置,且返还每级强化的强化粉',    price:30000, icon:'🔄', effect:{type:'inventory',realId:88,count:1} },
  { cat:'功能', name:'经验转移符',   desc:'使用后,选择两张张卡牌,将第一张卡牌的经验转移至第二张卡牌',     price:15000, icon:'↗️', effect:{type:'inventory',realId:89,count:1} },
  { cat:'功能', name:'星辰命名笔',   desc:'使用后,选择一张卡牌,重新命名该卡牌',     price:5000,  icon:'✏️', effect:{type:'inventory',realId:90,count:1} },
  { cat:'功能', name:'羁绊觉醒石',   desc:'使用后,选择一张卡牌,解锁羁绊(PVP无效）',     price:35000, icon:'💫', effect:{type:'inventory',realId:91,count:1} },
  { cat:'功能', name:'背包扩容符',   desc:'使用后,增加10个背包格',   price:20000, icon:'📦', effect:{type:'inventory',realId:92,count:1} },

  { cat:'战斗', name:'攻击卷轴',    desc:'下次战斗攻击+25%(PVP无效)',     price:6000,  icon:'⚡', effect:{type:'buff',key:'atk',val:25} },
  { cat:'战斗', name:'防御卷轴',    desc:'下次战斗防御+25%(PVP无效)',     price:6000,  icon:'🛡️', effect:{type:'buff',key:'def',val:25} },
  { cat:'战斗', name:'速度卷轴',    desc:'下次战斗攻速+20%(PVP无效)',     price:6000,  icon:'💨', effect:{type:'buff',key:'spd',val:20} },
  { cat:'战斗', name:'暴击药水',    desc:'暴击率+15%(PVP无效)',           price:7000,  icon:'💥', effect:{type:'buff',key:'crit',val:15} },
  { cat:'战斗', name:'生命护盾',    desc:'开场20%最大生命护盾( PVP无效)',  price:8000,  icon:'💚', effect:{type:'buff',key:'shield',val:20} },
  { cat:'战斗', name:'复活十字章',  desc:'战斗失败可复活一次( PVP无效)',   price:12000, icon:'✝️', effect:{type:'buff',key:'revive',val:1} },
  { cat:'战斗', name:'能量药剂',    desc:'初始能量+50%(PVP无效)',         price:9000,  icon:'🔋', effect:{type:'buff',key:'energy',val:50} },

  { cat:'经济', name:'双倍金币卡',  desc:'下场战斗金币翻倍',      price:7000,  icon:'💳', effect:{type:'buff',key:'gold2x',val:1} },
  { cat:'经济', name:'经验加成卡',  desc:'下场战斗经验+60%',      price:6500,  icon:'💳', effect:{type:'buff',key:'expUp',val:60} },
  { cat:'经济', name:'三倍金币卡',  desc:'下场战斗金币三倍',      price:18000, icon:'💳', effect:{type:'buff',key:'gold3x',val:1} },
  { cat:'经济', name:'掉落加成符',  desc:'下场战斗掉落率翻倍',    price:8000,  icon:'🍀', effect:{type:'buff',key:'drop2x',val:1} },

  { cat:'特殊', name:'藏宝图',      desc:'使用后,获得随机的珍贵物品*1',     price:15000, icon:'🗺️', effect:{type:'inventory',realId:16,count:1} },
  { cat:'特殊', name:'道具礼盒',    desc:'打开获得随机道具',     price:4000,  icon:'🎁', effect:{type:'inventory',realId:9,count:1} },
  { cat:'特殊', name:'装备礼盒',    desc:'打开获得随机装备',     price:7000,  icon:'🎁', effect:{type:'inventory',realId:10,count:1} },
  { cat:'特殊', name:'随机技能书',  desc:'随机技能书一本',       price:9000,  icon:'📖', effect:{type:'inventory',realId:5,count:1} },
  { cat:'特殊', name:'幸运符',      desc:'提高制作卡牌时的高品质概率',     price:12000, icon:'🍀', effect:{type:'inventory',realId:15,count:1} },
  { cat:'特殊', name:'远古召唤卷',  desc:'来自神秘法师特殊的仪式，使用后,获得随机2-4级卡，品质随机',     price:40000, icon:'📯', effect:{type:'inventory',realId:16,count:2} },
];

export class ShopView {
  constructor(itemDb, inventory, cardDb, cardInventory, player, { onPlayerUpdate } = {}) {
    this.itemDb = itemDb;
    this.inventory = inventory;
    this.cardDb = cardDb;
    this.cardInventory = cardInventory;
    this.player = player;
    this.onPlayerUpdate = onPlayerUpdate;
    this.tab = 'recharge';
  }

  render(root) {
    root.innerHTML = `<div class="page shop-page">
      <header class="shop-header"><h1>商城</h1><p class="shop-hint">💎钻石·💰金币·🃏卡牌包·📦${SHOP_ITEMS.length}种道具</p></header>
      <div class="shop-tabs">${TABS.map(t=>`<button type="button" class="shop-tab" data-tab="${t.id}">${t.label}</button>`).join('')}</div>
      <div id="shop-body" class="shop-body"></div><p id="shop-toast" class="bag-toast hidden"></p></div>`;
    root.querySelectorAll('.shop-tab').forEach(btn=>{btn.addEventListener('click',()=>{audio.playSfx('click');this.tab=btn.dataset.tab;this.renderBody(root);});});
    this.renderBody(root);
  }

  renderBody(root) {
    root.querySelectorAll('.shop-tab').forEach(btn=>btn.classList.toggle('active',btn.dataset.tab===this.tab));
    const body=root.querySelector('#shop-body');
    if(this.tab==='recharge')this.renderRecharge(body,root);
    else if(this.tab==='pack')this.renderPack(body,root);
    else this.renderItem(body,root);
  }

  renderRecharge(body,root){
    body.innerHTML=`<p class="shop-section-title">💎钻石充值</p><div class="shop-grid">${payData.map(p=>`<div class="shop-card"><div class="shop-card-icon">💎</div><div class="shop-card-body"><h3>${p.pay_value}钻石</h3><p>${p.pay_give>0?'赠送'+p.pay_give:'无赠送'}</p></div><div class="shop-card-footer"><span class="shop-price">¥${p.pay_price}</span><button type="button" class="shop-buy-btn" data-type="recharge" data-id="${p.pay_id}">${p.pay_give>0?'🔥热卖':'购买'}</button></div></div>`).join('')}</div>`;
    body.querySelectorAll('[data-type=recharge]').forEach(btn=>{btn.addEventListener('click',()=>{audio.playSfx('click');const p=payData.find(x=>x.pay_id===Number(btn.dataset.id));if(!p)return;this.player.gem=(this.player.gem||0)+p.pay_value+(p.pay_give||0);this.onPlayerUpdate?.();this.toast(root,'充值成功！');});});
  }

  renderPack(body,root){
    body.innerHTML=`<p class="shop-section-title">🃏卡牌包</p><div class="shop-grid">${packData.map(p=>{const qs=[p.firstQuality,p.secondQuality,p.thirdQuality].filter(Boolean);const qd=qs.map(q=>QUALITY_NAMES[q]||q).join('~');const gp=p.redDiamond>0?p.redDiamond:null;const gop=p.gold>0?p.gold:null;return`<div class="shop-card"><div class="shop-card-icon">🃏</div><div class="shop-card-body"><h3>${p.item_name}</h3><p>随机${qd}卡牌</p><span class="shop-pack-badge">${qd}</span></div><div class="shop-card-footer"><span class="shop-price">${gp?'💎'+gp:''}${gop?'💰'+gop:''}</span><button type="button" class="shop-buy-btn" data-type="pack" data-id="${p.item_id}" data-gem="${gp||0}" data-gold="${gop||0}">购买</button></div></div>`;}).join('')}</div>`;
    body.querySelectorAll('[data-type=pack]').forEach(btn=>{btn.addEventListener('click',()=>{audio.playSfx('click');const pk=packData.find(x=>x.item_id===Number(btn.dataset.id));if(!pk)return;const gm=Number(btn.dataset.gem),go=Number(btn.dataset.gold);if(gm>0&&(this.player.gem||0)<gm){this.toast(root,'钻石不足');return;}if(go>0&&(this.player.gold||0)<go){this.toast(root,'金币不足');return;}if(gm>0)this.player.gem-=gm;else if(go>0)this.player.gold-=go;const qs=[pk.firstQuality,pk.secondQuality,pk.thirdQuality].filter(Boolean);const q=qs[Math.floor(Math.random()*qs.length)];const cs=this.cardDb.getCollectibleCards().filter(c=>c.quality===q);if(!cs.length){this.toast(root,'无可用卡牌');return;}const c=cs[Math.floor(Math.random()*cs.length)];const r=this.cardInventory.addCard(c.id,0,{craftQuality:1});if(!r.ok){this.toast(root,'背包已满');return;}this.onPlayerUpdate?.();this.toast(root,'🎉抽到「'+c.name+'」');});});
  }

  renderItem(body,root){
    const cats=[...new Set(SHOP_ITEMS.map(i=>i.cat))];
    let h=`<p class="shop-section-title">📦道具商店(${SHOP_ITEMS.length}种)</p>`;
    const map={}; let idx=0;
    for(const cat of cats){const items=SHOP_ITEMS.filter(i=>i.cat===cat);for(const it of items){map[idx]=it;idx++;}}
    for(const cat of cats){
      const items=SHOP_ITEMS.filter(i=>i.cat===cat);
      h+=`<div class="shop-category-block"><h3 class="shop-cat-head">${this._catIcon(cat)}${cat}</h3><div class="shop-grid">`;
      for(let j=0;j<items.length;j++){
        const it=items[j]; const id=Object.keys(map).find(k=>map[k]===it);
        h+=`<div class="shop-card"><div class="shop-card-icon">${it.icon}</div><div class="shop-card-body"><h3>${it.name}</h3><p>${it.desc}</p></div><div class="shop-card-footer"><span class="shop-price">💰${it.price}</span><button type="button" class="shop-buy-btn" data-type="item" data-idx="${id}" data-price="${it.price}">购买</button></div></div>`;
      }
      h+='</div></div>';
    }
    body.innerHTML=h;
    body.querySelectorAll('[data-type=item]').forEach(btn=>{btn.addEventListener('click',()=>{
      audio.playSfx('click');
      const it=map[Number(btn.dataset.idx)];
      if(!it)return;
      const price=Number(btn.dataset.price);
      if((this.player.gold||0)<price){this.toast(root,'金币不足');return;}
      const inventoryEffect=it.effect;
      if(inventoryEffect.type==='inventory'){
        if(!this.inventory||!this.itemDb?.getById(inventoryEffect.realId)){
          this.toast(root,'道具配置缺失，未扣除金币');
          return;
        }
        if(!this.inventory.addItem(inventoryEffect.realId,inventoryEffect.count)){
          this.toast(root,'背包已满，未扣除金币');
          return;
        }
        this.player.gold-=price;
        this.toast(root,'购买成功：'+it.name);
        this.onPlayerUpdate?.();
        return;
      }
      this.player.gold-=price;
      const e=it.effect;
      switch(e.type){
        case'gold':this.player.gold=(this.player.gold||0)+e.amount;this.toast(root,'获得'+e.amount+'金币！');break;
        case'gem':this.player.gem=(this.player.gem||0)+e.amount;this.toast(root,'获得'+e.amount+'钻石！');break;
        case'honor':this.player.honor=(this.player.honor||0)+e.amount;this.toast(root,'获得'+e.amount+'荣誉！');break;
        case'exp':this.player.exp=(this.player.exp||0)+e.amount;this.toast(root,'获得大量经验！');break;
        case'stamina':this.player.stamina=Math.min(200,(this.player.stamina||0)+e.amount);this.toast(root,'体力恢复'+e.amount+'！');break;
        case'inventory':if(this.inventory)this.inventory.addItem(e.realId,e.count);this.toast(root,'获得'+it.name+'！');break;
        case'buff':this._applyBuff(e);this.toast(root,it.name+'已生效！');break;
      }
      this.onPlayerUpdate?.();
    });});
  }

  _applyBuff(e){
    if(!this.player.buffs)this.player.buffs={};
    if(['gold2x','gold3x','drop2x','revive'].includes(e.key))this.player.buffs[e.key]=(this.player.buffs[e.key]||0)+e.val;
    else this.player.buffs[e.key]=e.val;
  }

  _catIcon(c){const m={'货币':'💰','强化':'✦','材料':'💎','功能':'🔧','战斗':'⚔️','经济':'📈','特殊':'🌟'};return m[c]||'📦';}

  toast(root,msg){const el=root.querySelector('#shop-toast');if(!el)return;el.textContent=msg;el.classList.remove('hidden');clearTimeout(this._t);this._t=setTimeout(()=>el.classList.add('hidden'),2200);}
}
