import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
const dir = path.resolve('tests/delivery-preview/dist');
const output = path.resolve('tests/delivery-preview/artifacts');
await mkdir(output, { recursive: true });
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const file = pathname === '/' ? path.join(dir, 'tests/delivery-preview/index.html') : path.join(dir, pathname);
  if (!file.startsWith(dir + path.sep)) { res.writeHead(404).end(); return; }
  try {
    res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
    res.end(await readFile(file));
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
let browser;
try {
  browser = await chromium.launch({ headless: true });
  for (const [width,height,label] of [[1440,1000,'desktop'],[949,900,'949px'],[390,844,'celular']]) {
    const page = await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
    const errors = [], external = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      if (route.request().url().startsWith(origin + '/')) return route.continue();
      external.push(route.request().url()); return route.abort();
    });
    await page.clock.install({time:new Date('2026-12-28T15:08:00Z')});
    await page.goto(origin);
    const ready = page.getByRole('region',{name:'Lista de pedidos prontos'});
    const team = page.getByRole('region',{name:'Lista de entregadores'});
    await ready.waitFor();
    const indicators=page.getByLabel('Indicadores de entregas',{exact:true});
    await indicators.getByRole('button',{name:'Prontos 6'}).click();
    assert.equal(await indicators.getByRole('button',{name:'Prontos 6'}).getAttribute('aria-pressed'),'true');
    assert.equal(await ready.getByText('URGENTE',{exact:true}).count(),1);
    const urgencyButton=ready.getByRole('button',{name:/Remover urgência do pedido/});
    const urgentCard=ready.locator('article').filter({has:page.getByText('URGENTE',{exact:true})});
    assert.equal(await urgencyButton.count(),0,'Urgência não deve ocupar espaço nos cartões fechados');
    await urgentCard.locator('summary').click();
    await urgencyButton.waitFor({state:'visible'});
    await urgentCard.locator('summary').click();
    assert.equal(await urgencyButton.count(),0,'Urgência recolhida novamente');
    for(let i=0;i<3;i++){
      await page.evaluate(()=>window.history.back());
      await page.waitForFunction(n=>Number(document.body.dataset.backCount)===n,i+1);
      assert.equal(new URL(page.url()).pathname,'/');
    }
    const card = ready.getByRole('button',{name:/#1357 · Mariana/});
    await card.click();
    const assignment = ready.getByRole('button',{name:'Designar Lucas',exact:true});
    await assignment.waitFor();
    assert.ok(await assignment.evaluate(e=>{const r=e.getBoundingClientRect(),p=e.closest('[aria-label="Lista de pedidos prontos"]').getBoundingClientRect();return r.top>=p.top-1&&r.bottom<=p.bottom+1;}),'Designação visível dentro da fila após selecionar');
    await card.click();
    assert.equal(await assignment.count(),0,'Segundo clique deve desmarcar');
    await page.getByRole('button',{name:'Pequi · Selecionar grupo'}).click();
    await page.getByLabel('Designar grupo',{exact:true}).getByRole('button',{name:/Designar.*Lucas/}).waitFor();
    assert.equal(await ready.getByRole('button',{name:/Designar.*Lucas/}).count(),0);
    await page.getByLabel('Designar grupo',{exact:true}).getByRole('button',{name:'Limpar'}).click();
    await card.click();
    await team.getByRole('button',{name:/Lucas.*Disponível/}).click();
    const list = team.getByRole('list',{name:'Entregas com Lucas'});
    await list.getByRole('button',{name:'Transferir'}).first().waitFor();
    await list.getByRole('button',{name:/Retirar pedido/}).first().waitFor();
    const result = await page.evaluate(() => {
      const regions = ['Lista de pedidos prontos','Lista de entregadores'].map(name => {
        const e = document.querySelector('[aria-label="'+name+'"]');
        return {name, width:e.clientWidth, scrollWidth:e.scrollWidth, overflow:getComputedStyle(e).overflowY, height:e.clientHeight, scrollHeight:e.scrollHeight};
      });
      const controls = [...document.querySelectorAll('[aria-label="Lista de pedidos prontos"] button,[aria-label="Lista de entregadores"] button')];
      return {viewport:innerWidth, body:document.documentElement.scrollWidth, regions, clipped:controls.filter(e=>e.scrollWidth>e.clientWidth+3).map(e=>e.textContent)};
    });
    await page.evaluate(() => { window.scrollTo(0,0); for(const el of document.querySelectorAll('[role="region"]')) el.scrollTop=0; });
    await page.screenshot({path:path.join(output,label+'.png'),fullPage:true,animations:'disabled'});
    console.log(label, JSON.stringify(result));
    assert.ok(result.body <= width+1, 'Página não deve ter rolagem horizontal');
    for (const r of result.regions) {
      assert.ok(r.scrollWidth<=r.width+2, r.name+' sem corte horizontal');
      assert.equal(r.overflow,'auto');
      assert.ok(r.scrollHeight>r.height,r.name+' tem rolagem independente');
    }
    assert.deepEqual(result.clipped,[],'Botões sem corte');
    await team.getByRole('button',{name:'Alterar cor de Lucas',exact:true}).click();
    const colorDialog=page.getByRole('dialog',{name:'Cor de Lucas'});
    await colorDialog.getByRole('button',{name:'Escolher cor #22c55e'}).click();
    assert.equal(await colorDialog.getByRole('button',{name:'Escolher cor #22c55e'}).getAttribute('aria-pressed'),'true');
    await page.screenshot({path:path.join(output,label+'-cor.png'),fullPage:false,animations:'disabled'});
    await colorDialog.getByRole('button',{name:'Salvar cor'}).click();
    await colorDialog.waitFor({state:'hidden'});
    await page.goto(origin+'/?promocao');
    await page.getByRole('button',{name:'Promoção de Hambúrguer em promoção'}).click();
    await page.getByRole('textbox',{name:'Preço promocional de Hambúrguer em promoção'}).fill('49,97');
    await page.getByRole('button',{name:'Salvar promoção'}).click();
    await page.getByText('PROMOÇÃO',{exact:true}).waitFor();
    assert.equal(await page.locator('s').filter({hasText:'67,90'}).count(),2);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Cartão de promoção sem rolagem horizontal');
    assert.ok(await page.locator('article').evaluateAll(articles=>articles.every(a=>a.scrollWidth<=a.clientWidth+1)),'Preços e botão sem corte');
    await page.screenshot({path:path.join(output,label+'-promocao.png'),fullPage:true,animations:'disabled'});
    assert.deepEqual(errors,[],'Sem exceções de JavaScript');
    assert.deepEqual(external,[],'Nenhuma consulta externa na prévia');
    await page.close();
  }
} finally {
  await browser?.close();
  server.close();
}
