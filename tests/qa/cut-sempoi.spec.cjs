const {test,expect}=require('@playwright/test')
const fs=require('node:fs')
const path=require('node:path')
const base=process.env.CUT_URL
if(!base || !['localhost','127.0.0.1','[::1]'].includes(new URL(base).hostname)) throw Error('Set CUT_URL to a local server')
const cases=fs.readFileSync(path.join(__dirname,'QA-100.csv'),'utf8').trim().split(/\r?\n/).slice(1).map(line=>line.split(','))
if(cases.length!==100||new Set(cases.map(r=>r[0])).size!==100)throw Error('Expected 100 distinct IDs')
test.describe.configure({mode:'parallel'})
for (const [id,size,target] of cases) {
 test(id+' '+target+' '+size,async({page},info)=>{
  const [width,height]=size.split('x').map(Number)
  await page.setViewportSize({width,height})
  const button=name=>page.getByRole('button',{name,exact:true})
  const heading=name=>page.getByRole('heading',{name,exact:true})
  let observed='Incomplete'
  try {
   await page.goto(base)
   await expect(button('Create')).toBeVisible()
   await expect(page.getByRole('img',{name:'Cut Sempoi logo'})).toBeHidden()
   if(target==='Create'){
    await button('Create').click()
    const dialog=page.getByRole('dialog',{name:'Create'})
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Tab')
    const focus=await dialog.evaluate(el=>({inside:el.contains(document.activeElement),label:document.activeElement.getAttribute('aria-label')||document.activeElement.innerText.slice(0,60)}))
    observed=JSON.stringify(focus)
    expect(focus.inside).toBe(true)
   }else{
    await button('All 24 ›').click()
    await expect(heading('Editing Toolbox')).toBeVisible()
    await button(target).click()
    await expect(heading(target)).toBeVisible()
    await button('Back').click()
    const destination=page.getByRole('heading',{name:/^(Cut Sempoi|Editing Toolbox)$/,level:1})
    await expect(destination).toBeVisible()
    observed=await destination.innerText()
    expect(observed.trim()).toBe('Editing Toolbox')
   }
  }finally{
   await info.attach('observation',{body:JSON.stringify({id,size,target,observed}),contentType:'application/json'})
  }
 })
}
