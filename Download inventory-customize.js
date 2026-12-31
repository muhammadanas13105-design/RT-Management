// R/T Management sidebar and product customization add-on.
// Include after the inventory page's existing module script.
(() => {
  'use strict';
  const style = document.createElement('style');
  style.textContent = `
  @media(min-width:850px){body:has(#app:not(.hide)) main{max-width:none;margin:0 0 0 218px;padding:20px 25px}body:has(#app:not(.hide)) #tabs{position:fixed;top:0;bottom:0;left:0;width:202px;display:flex;flex-direction:column;flex-wrap:nowrap;align-items:stretch;background:#0c1938;margin:0;padding:92px 12px 16px;z-index:5;overflow:auto;gap:8px}#tabs button{text-align:left;width:100%}body:has(#app:not(.hide)) header{position:relative;z-index:6}}
  @media(max-width:849px){#tabs{display:flex;flex-wrap:wrap}#tabs button{flex:1 1 125px}}
  #rtEditModal{position:fixed;inset:0;z-index:999;background:#06102caa;display:flex;align-items:center;justify-content:center;padding:12px}#rtEditModal[hidden]{display:none}#rtEditModal .rtbox{width:min(570px,100%);max-height:90vh;overflow:auto;background:white;padding:24px;border-radius:14px;box-shadow:0 12px 40px #0005}#rtEditModal label{display:block;margin:12px 0;font-weight:bold}#rtEditModal input{display:block;width:100%;padding:10px;margin-top:5px;border:1px solid #bdc9e0;border-radius:7px}#rtEditModal img{width:80px;height:100px;object-fit:cover}#rtEditModal .actions{display:flex;gap:10px}#rtEditModal .error{color:#b00020}`;
  document.head.appendChild(style);
  const escapeHTML = x => String(x ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const modal = document.createElement('div');
  modal.id = 'rtEditModal'; modal.hidden = true; document.body.appendChild(modal);
  let client, currentProducts = [], busy = false;
  async function initClient() {
    if (client) return client;
    const cfg = window.RT_CONFIG;
    if (!cfg?.supabaseUrl || !cfg?.supabaseAnonKey) throw Error('Supabase config.js missing');
    const mod = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
    client = mod.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
    return client;
  }
  async function fetchProducts() {
    const db = await initClient();
    const {data,error} = await db.from('rt_products').select('id,name,sku,brand,picture_url,sizes').limit(1000);
    if (error) throw error;
    currentProducts = data || [];
  }
  async function attachButtons() {
    if (busy) return;
    const table = document.querySelector('#productRows');
    if (!table) return;
    busy = true;
    try {
      await fetchProducts();
      for (const tr of table.querySelectorAll('tr')) {
        if (tr.querySelector('.rt-customize')) continue;
        const cells = tr.querySelectorAll('td');
        if (cells.length < 5) continue;
        const name = cells[1].textContent.trim(), sku = cells[2].textContent.trim(), brand = cells[3].textContent.trim();
        const product = currentProducts.find(p => p.name === name && (p.sku || '') === sku && p.brand === brand);
        if (!product) continue;
        const td = document.createElement('td');
        const btn = document.createElement('button');
        btn.className = 'rt-customize'; btn.textContent = 'Customize';
        btn.addEventListener('click', () => openEditor(product.id));
        td.appendChild(btn); tr.appendChild(td);
      }
      const header = table.closest('table')?.querySelector('thead tr');
      if (header && !header.querySelector('.rt-customize-heading')) {
        const th = document.createElement('th'); th.className = 'rt-customize-heading'; th.textContent = 'Action'; header.appendChild(th);
      }
    } catch (e) { console.error('Customize load:',e.message); }
    finally { busy = false; }
  }
  function openEditor(id) {
    const p = currentProducts.find(x => x.id === id); if (!p) return;
    modal.hidden = false;
    modal.innerHTML = `<div class="rtbox" role="dialog" aria-modal="true" aria-label="Customize Product">
      <h2>Customize Product</h2><form id="rtEditForm">
      <label>Product Name<input name="name" required value="${escapeHTML(p.name)}"></label>
      <label>SKU<input name="sku" value="${escapeHTML(p.sku)}"></label>
      <label>Custom Sizes (comma separated)<input name="sizes" required value="${escapeHTML((p.sizes||[]).join(','))}"></label>
      <label>New Picture (JPG, PNG or WEBP, max 120 KB)<input name="picture" type="file" accept="image/jpeg,image/png,image/webp"></label>
      <label>Or Picture URL<input name="picture_url" type="url" value="${p.picture_url?.startsWith('data:') ? '' : escapeHTML(p.picture_url)}" placeholder="https://..."></label>
      ${p.picture_url ? `<img src="${escapeHTML(p.picture_url)}" alt="Current picture">` : '<p>No picture yet</p>'}
      <p id="rtEditMsg"></p><div class="actions"><button type="submit">Save Changes</button><button type="button" id="rtCancel">Cancel</button></div>
      </form></div>`;
    document.getElementById('rtCancel').onclick = () => {modal.hidden = true;};
    document.getElementById('rtEditForm').onsubmit = async event => {
      event.preventDefault();
      const f = event.currentTarget, msg = document.getElementById('rtEditMsg');
      const name = f.elements.name.value.trim(), sku = f.elements.sku.value.trim(), sizes = f.elements.sizes.value.split(',').map(x=>x.trim()).filter(Boolean);
      if (!name || !sizes.length) {msg.textContent='Name and sizes required';return;}
      const updates = {name,sku:sku||null,sizes};
      const file = f.elements.picture.files[0];
      try {
        msg.textContent='Saving...';
        if (file) {
          if (file.size > 120*1024) throw Error('Picture is over 120 KB. Please choose a smaller image.');
          updates.picture_url = await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Image read failed'));reader.readAsDataURL(file);});
        } else if (f.elements.picture_url.value.trim()) {
          updates.picture_url = f.elements.picture_url.value.trim();
        }
        const db = await initClient();
        const {error} = await db.from('rt_products').update(updates).eq('id',id);
        if (error) throw error;
        modal.hidden = true;
        window.location.reload();
      } catch(e) {msg.textContent='Could not save: '+e.message;msg.className='error';}
    };
  }
  let timer;
  const observer = new MutationObserver(()=>{clearTimeout(timer);timer=setTimeout(attachButtons,180);});
  observer.observe(document.body,{childList:true,subtree:true});
  document.addEventListener('click',e=>{if(e.target===modal)modal.hidden=true;});
  attachButtons();
})();
