import { audio } from '../core/AudioManager.js';
import payData from '../data/pay.json';
import packData from '../data/tearPackageItem.json';

const TABS = [
  { id: 'recharge', label: '充值' },
  { id: 'pack', label: '卡牌包' },
  { id: 'item', label: '道具' },
];

const QUALITY_NAMES = { 1: '普通', 2: '优秀', 3: '精良', 4: '史诗', 5: '传说', 6: '逆天' };

const SHOP_ITEMS = [
  { cat:'货币', name:'金币礼盒', desc:'获得5,000金币', price:5, icon:'🎁', effect:{type:'gold',amount:5000} },
  { cat:'货币', name:'红钻礼盒', desc:'获得10钻石', price:15000, icon:'🎁', effect:{type:'gem',amount:10} },
  { cat:'货币', name:'荣誉礼盒', desc:'获得5,000荣誉', price:8000, icon:'🎁', effect:{type:'honor',amount:5000} },
  { cat:'货币', name:'豪华金币箱', desc:'获得20,000金币', price:18000, icon:'🎁', effect:{type:'gold',amount:20000} },
  { cat:'货币', name:'超值钻石包', desc:'获得50钻石', price:65000, icon:'💎', effect:{type:'gem',amount:50} },
  { cat:'货币', name:'经验大礼包', desc:'获得大量经验值', price:5000, icon:'🧪', effect:{type:'exp',amount:5000} },
  { cat:'货币', name:'体力药水·大', desc:'恢复100点体力', price:4000, icon:'🧪', effect:{type:'stamina',amount:100} },

  { cat:'强化', name:'一级强化粉×30', desc:'用于强化1级卡牌', price:5000, icon:'✦', effect:{type:'inventory',realId:10001,count:30} },
  { cat:'强化', name:'二级强化粉×20', desc:'用于强化2级卡牌', price:7000, icon:'✦', effect:{type:'inventory',realId:10002,count:20} },
  { cat:'强化', name:'三级强化粉×15', desc:'用于强化3级卡牌', price:10000, icon:'✦', effect:{type:'inventory',realId:10003,count:15} },
  { cat:'强化', name:'四级强化粉×10', desc:'用于强化4级卡牌', price:15000, icon:'✦', effect:{type:'inventory',realId:10004,count:10} },
  { cat:'强化', name:'五级强化粉×6', desc:'用于强化5级卡牌', price:22000, icon:'✦', effect:{type:'inventory',realId:10005,count:6} },

  { cat:'材料', name:'低级宝石×10', desc:'制作卡牌材料', price:2000, icon:'💎', effect:{type:'inventory',realId:30051,count:10} },
  { cat:'材料', name:'中级宝石×8', desc:'制作卡牌材料', price:4000, icon:'💎', effect:{type:'inventory',realId:30052,count:8} },
  { cat:'材料', name:'高级宝石×5', desc:'制作卡牌材料', price:8000, icon:'💎', effect:{type:'inventory',realId:30053,count:5} },
  { cat:'材料', name:'传说宝石×2', desc:'制作卡牌材料', price:15000, icon:'💎', effect:{type:'inventory',realId:30054,count:2} },
  { cat:'材料', name:'羊皮纸×25', desc:'制作卡牌基础材料', price:3500, icon:'📜', effect:{type:'inventory',realId:30055,count:25} },
  { cat:'材料', name:'保护符×8', desc:'制作失败不耗材料', price:5000, icon:'🛡️', effect:{type:'inventory',realId:31055,count:8} },
  { cat:'材料', name:'魔法粉尘×15', desc:'特殊道具制作材料', price:4500, icon:'✨', effect:{type:'inventory',realId:17,count:15} },

  { cat:'功能', name:'洗练石·品质', desc:'选择卡牌→重新洗练制作品质', price:25000, icon:'🔮', effect:{type:'inventory',realId:80,count:1} },
  { cat:'功能', name:'洗练石·属性', desc:'选择卡牌→重新洗练强化属性', price:18000, icon:'🎲', effect:{type:'inventory',realId:81,count:1} },
  { cat:'功能', name:'品质升阶石', desc:'选择卡牌→制作品质+1', price:50000, icon:'⬆️', effect:{type:'inventory',realId:82,count:1} },
  { cat:'功能', name:'逆天觉醒符', desc:'选择卡牌→直接提升至传说品质', price:150000, icon:'🔥', effect:{type:'inventory',realId:83,count:1} },
  { cat:'功能', name:'技能书·攻击', desc:'获得攻击系技能点', price:12000, icon:'⚔️', effect:{type:'inventory',realId:84,count:1} },
  { cat:'功能', name:'技能书·防御', desc:'获得防御系技能点', price:12000, icon:'🛡️', effect:{type:'inventory',realId:85,count:1} },
  { cat:'功能', name:'技能书·辅助', desc:'获得辅助系技能点', price:12000, icon:'💊', effect:{type:'inventory',realId:86,count:1} },
  { cat:'功能', name:'技能遗忘卷轴', desc:'重置技能并返还技能点', price:8000, icon:'📜', effect:{type:'inventory',realId:87,count:1} },
  { cat:'功能', name:'卡牌重置石', desc:'选择卡牌→重置强化并返还强化粉', price:30000, icon:'🔄', effect:{type:'inventory',realId:88,count:1} },
  { cat:'功能', name:'经验转移符', desc:'选择两张卡牌→转移卡牌经验', price:15000, icon:'↗️', effect:{type:'inventory',realId:89,count:1} },
  { cat:'功能', name:'星辰命名笔', desc:'选择卡牌→设置自定义名称', price:5000, icon:'✏️', effect:{type:'inventory',realId:90,count:1} },
  { cat:'功能', name:'羁绊觉醒石', desc:'激活下次PVE 20%生命护盾', price:35000, icon:'💫', effect:{type:'inventory',realId:91,count:1} },
  { cat:'功能', name:'背包扩容符', desc:'使用后永久增加10个道具背包格', price:20000, icon:'📦', effect:{type:'inventory',realId:92,count:1} },

  { cat:'战斗', name:'攻击卷轴', desc:'下次战斗攻击+25%', price:6000, icon:'⚡', effect:{type:'buff',key:'atk',val:25} },
  { cat:'战斗', name:'防御卷轴', desc:'下次战斗防御+25%', price:6000, icon:'🛡️', effect:{type:'buff',key:'def',val:25} },
  { cat:'战斗', name:'速度卷轴', desc:'下次战斗攻速+20%', price:6000, icon:'💨', effect:{type:'buff',key:'spd',val:20} },
  { cat:'战斗', name:'暴击药水', desc:'暴击率+15%', price:7000, icon:'💥', effect:{type:'buff',key:'crit',val:15} },
  { cat:'战斗', name:'生命护盾', desc:'开场20%最大生命护盾', price:8000, icon:'💚', effect:{type:'buff',key:'shield',val:20} },
  { cat:'战斗', name:'复活十字章', desc:'战斗失败可复活一次', price:12000, icon:'✝️', effect:{type:'buff',key:'revive',val:1} },
  { cat:'战斗', name:'能量药剂', desc:'初始能量+50%', price:9000, icon:'🔋', effect:{type:'buff',key:'energy',val:50} },

  { cat:'经济', name:'双倍金币卡', desc:'下场战斗金币翻倍', price:7000, icon:'💳', effect:{type:'buff',key:'gold2x',val:1} },
  { cat:'经济', name:'经验加成卡', desc:'下场战斗经验+60%', price:6500, icon:'💳', effect:{type:'buff',key:'expUp',val:60} },
  { cat:'经济', name:'三倍金币卡', desc:'下场战斗金币三倍', price:18000, icon:'💳', effect:{type:'buff',key:'gold3x',val:1} },
  { cat:'经济', name:'掉落加成符', desc:'下场战斗掉落率翻倍', price:8000, icon:'🍀', effect:{type:'buff',key:'drop2x',val:1} },

  { cat:'特殊', name:'藏宝图', desc:'使用获得随机宝藏', price:15000, icon:'🗺️', effect:{type:'inventory',realId:16,count:1} },
  { cat:'特殊', name:'道具礼盒', desc:'打开获得随机道具', price:4000, icon:'🎁', effect:{type:'inventory',realId:9,count:1} },
  { cat:'特殊', name:'装备礼盒', desc:'打开获得随机装备', price:7000, icon:'🎁', effect:{type:'inventory',realId:10,count:1} },
  { cat:'特殊', name:'随机技能书', desc:'随机技能书一本', price:9000, icon:'📖', effect:{type:'inventory',realId:5,count:1} },
  { cat:'特殊', name:'幸运符', desc:'提高制作品质概率', price:12000, icon:'🍀', effect:{type:'inventory',realId:15,count:1} },
  { cat:'特殊', name:'远古召唤卷', desc:'必定召唤高品卡牌', price:40000, icon:'📯', effect:{type:'inventory',realId:16,count:2} },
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
    body.querySelectorAll('[data-type=pack]').forEach(btn=>{btn.addEventListener('click',()=>{
      audio.playSfx('click');
      const pk=packData.find(x=>x.item_id===Number(btn.dataset.id)); if(!pk)return;
      const gm=Number(btn.dataset.gem),go=Number(btn.dataset.gold);
      if(gm>0&&(this.player.gem||0)<gm){this.toast(root,'钻石不足');return;}
      if(go>0&&(this.player.gold||0)<go){this.toast(root,'金币不足');return;}
      const qs=[pk.firstQuality,pk.secondQuality,pk.thirdQuality].filter(Boolean);
      const q=qs[Math.floor(Math.random()*qs.length)];
      const cs=this.cardDb.getCollectibleCards().filter(c=>c.quality===q);
      if(!cs.length){this.toast(root,'无可用卡牌');return;}
      const c=cs[Math.floor(Math.random()*cs.length)];
      const r=this.cardInventory.addCard(c.id,0,{craftQuality:1});
      if(!r.ok){this.toast(root,'卡牌背包已满，未扣除货币');return;}
      if(gm>0)this.player.gem-=gm; else if(go>0)this.player.gold-=go;
      this.onPlayerUpdate?.();
      this.toast(root,'🎉抽到「'+c.name+'」');
    });});
  }

  renderItem(body,root){
    const cats=[...new Set(SHOP_ITEMS.map(i=>i.cat))];
    let h=`<p class="shop-section-title">📦道具商店（${SHOP_ITEMS.length}种）</p>`;
    const map={}; let idx=0;
    for(const cat of cats){for(const it of SHOP_ITEMS.filter(i=>i.cat===cat)){map[idx]=it;idx++;}}
    for(const cat of cats){
      const items=SHOP_ITEMS.filter(i=>i.cat===cat);
      h+=`<div class="shop-category-block"><h3 class="shop-cat-head">${this._catIcon(cat)}${cat}</h3><div class="shop-grid">`;
      for(const it of items){
        const id=Object.keys(map).find(k=>map[k]===it);
        h+=`<div class="shop-card"><div class="shop-card-icon">${it.icon}</div><div class="shop-card-body"><h3>${it.name}</h3><p>${it.desc}</p></div><div class="shop-card-footer"><span class="shop-price">💰${it.price}</span><button type="button" class="shop-buy-btn" data-type="item" data-idx="${id}" data-price="${it.price}">购买</button></div></div>`;
      }
      h+='</div></div>';
    }
    body.innerHTML=h;
    body.querySelectorAll('[data-type=item]').forEach(btn=>{btn.addEventListener('click',()=>{
      audio.playSfx('click');
      const it=map[Number(btn.dataset.idx)];
      if(!it)return;
      try {
        this.purchaseItem(it, Number(btn.dataset.price));
        this.onPlayerUpdate?.();
        this.toast(root, it.name+'购买成功！');
      } catch (error) {
        console.error('[ShopPurchaseError]', { item: it?.name, effect: it?.effect, error });
        this.toast(root, `购买失败：${error?.message || '未知错误'}`);
      }
    });});
  }

  purchaseItem(item, price) {
    if(!Number.isFinite(price)||price<0) throw new Error('商品价格配置无效');
    if((this.player.gold||0)<price) throw new Error('金币不足');
    const effect=item?.effect;
    if(!effect?.type) throw new Error('商品效果配置缺失');

    // 可能失败的库存写入必须先成功，之后才允许扣款。
    if(effect.type==='inventory') {
      const realItem=this.itemDb?.getById?.(effect.realId);
      if(!realItem) throw new Error(`道具ID ${effect.realId} 不存在于 ItemDatabase`);
      if(!this.inventory?.addItem?.(effect.realId,effect.count)) throw new Error('道具背包已满');
      this.player.gold-=price;
      return;
    }

    this.player.gold-=price;
    switch(effect.type){
      case'gold':this.player.gold=(this.player.gold||0)+effect.amount;break;
      case'gem':this.player.gem=(this.player.gem||0)+effect.amount;break;
      case'honor':this.player.honor=(this.player.honor||0)+effect.amount;break;
      case'exp':this.player.exp=(this.player.exp||0)+effect.amount;break;
      case'stamina':this.player.stamina=Math.min(200,(this.player.stamina||0)+effect.amount);break;
      case'buff':this._applyBuff(effect);break;
      default:
        this.player.gold+=price;
        throw new Error(`不支持的商品效果：${effect.type}`);
    }
  }

  _applyBuff(e){
    if(!this.player.buffs)this.player.buffs={};
    if(['gold2x','gold3x','drop2x','revive'].includes(e.key))this.player.buffs[e.key]=(this.player.buffs[e.key]||0)+e.val;
    else this.player.buffs[e.key]=e.val;
  }

  _catIcon(c){const m={'货币':'💰','强化':'✦','材料':'💎','功能':'🔧','战斗':'⚔️','经济':'📈','特殊':'🌟'};return m[c]||'📦';}
  toast(root,msg){const el=root.querySelector('#shop-toast');if(!el)return;el.textContent=msg;el.classList.remove('hidden');clearTimeout(this._t);this._t=setTimeout(()=>el.classList.add('hidden'),2200);}
}
