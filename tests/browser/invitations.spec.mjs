import {test,expect} from '@playwright/test'
import {randomUUID} from 'node:crypto'
import {client,sql,removeTestUsers} from '../../scripts/local-test-helpers.mjs'

const checked=async promise=>{const result=await promise;if(result.error)throw new Error(`Invitation browser fixture failed (${result.error.code})`);return result.data}
const login=async(page,email,password)=>{await page.goto('/iniciar-sesion');await page.getByLabel('Correo electrónico',{exact:true}).fill(email);await page.getByLabel('Contraseña',{exact:true}).fill(password);await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();await expect(page.getByRole('heading',{name:'Mis eventos',exact:true})).toBeVisible()}

for(const width of [360,1440])test(`unified invitation list at ${width}px`,async({browser})=>{
  const users=[],contexts=[],password=`DeliveryBrowser42-${randomUUID()}`,waUrls=[]
  let eventId
  try{
    for(const role of ['owner','content']){
      const sdk=client(),email=`jotopa-unified-browser-${randomUUID()}@example.test`,data=await checked(sdk.auth.signUp({email,password,options:{data:{full_name:`Delivery ${role}`}}}));users.push({sdk,email,id:data.user.id})
    }
    const sdk=users[0].sdk
    eventId=await checked(sdk.rpc('create_event',{p_title:'Nuestro encuentro',p_slug:`unified-browser-${randomUUID()}`,p_type:'other',p_starts_at:new Date(Date.now()+86400000*10).toISOString()}))
    sql(`update public.events set status='active' where id='${eventId}';insert into public.event_members(event_id,user_id,role) values('${eventId}','${users[1].id}','content');`)
    const ana=await checked(sdk.rpc('save_guest',{p_event_id:eventId,p_data:{full_name:'Ana de prueba',phone:'+595981123456',companions_allowed:0}}))
    await checked(sdk.rpc('save_guest',{p_event_id:eventId,p_data:{full_name:'Bruno de prueba',phone:'+12025550123',companions_allowed:1}}))
    const ownerContext=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});contexts.push(ownerContext)
    await ownerContext.route('https://api.whatsapp.com/**',route=>{waUrls.push(route.request().url());return route.fulfill({contentType:'text/html',body:'<p>Prueba local de WhatsApp. No se envió ningún mensaje.</p>'})})
    const page=await ownerContext.newPage();await login(page,users[0].email,password)
    await page.goto(`/eventos/${eventId}/invitaciones`)
    await expect(page.getByRole('heading',{name:'Tus invitados.'})).toBeVisible()
    const anaRow=page.locator('li').filter({hasText:'Ana de prueba'})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    await page.getByRole('searchbox',{name:'Buscar por nombre o teléfono'}).fill('Ana')
    await page.getByRole('button',{name:'Buscar',exact:true}).click()
    await expect(page.getByText('1 persona ·',{exact:false})).toBeVisible()
    await expect(page.getByText('Bruno de prueba',{exact:true})).toHaveCount(0)
    await anaRow.getByRole('button',{name:'Enviar',exact:true}).click()
    await expect(page.getByRole('heading',{name:'Ana de prueba',exact:true})).toBeVisible()
    await page.getByRole('button',{name:'Abrir WhatsApp',exact:true}).click()
    await expect.poll(()=>waUrls.length).toBe(1)
    await expect(page.getByRole('heading',{name:'¿Pudiste enviarlo?'})).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading',{name:'¿Pudiste enviarlo?'})).toBeVisible()
    await page.getByRole('button',{name:'No se envió'}).click()
    await expect(anaRow.getByRole('button',{name:'Enviar',exact:true})).toBeVisible()
    const before=await checked(sdk.rpc('list_invitation_recipients',{p_event_id:eventId,p_search:'Ana'}))
    expect(before.rows[0].sent_at).toBe(null)
    await anaRow.getByRole('button',{name:'Enviar',exact:true}).click()
    await page.getByRole('button',{name:'Abrir WhatsApp',exact:true}).click()
    await expect.poll(()=>waUrls.length).toBe(2)
    await page.getByRole('button',{name:'Sí, enviado'}).click()
    await expect(anaRow.getByRole('button',{name:'Reenviar',exact:true})).toBeVisible()
    const after=await checked(sdk.rpc('list_invitation_recipients',{p_event_id:eventId,p_search:'Ana'}))
    expect(after.rows[0].sent_at).not.toBe(null)
    expect(after.rows[0].rsvp_status).toBe('pending')
    await anaRow.getByRole('button',{name:'Reenviar',exact:true}).click()
    await expect(page.getByText('Texto: Recordatorio amable')).toBeVisible()
    await page.getByRole('button',{name:'Cerrar',exact:true}).click()
    await page.getByRole('button',{name:'Enviados'}).click()
    const download=page.waitForEvent('download')
    await page.getByRole('button',{name:'Descargar lista filtrada'}).click()
    expect((await download).suggestedFilename()).toBe('jotopa-invitaciones-filtradas.xlsx')
    await anaRow.getByText('Corregir estado').click()
    await anaRow.getByRole('button',{name:'Marcar como no enviado'}).click()
    await page.getByRole('button',{name:'Todos',exact:true}).click()
    await expect(anaRow.getByRole('button',{name:'Enviar',exact:true})).toBeVisible()
    expect((await checked(sdk.rpc('list_invitation_recipients',{p_event_id:eventId,p_search:'Ana'}))).rows[0].sent_at).toBe(null)
    const restricted=await browser.newContext({viewport:{width,height:900}});contexts.push(restricted)
    const tab=await restricted.newPage();await login(tab,users[1].email,password)
    await tab.goto(`/eventos/${eventId}/invitaciones`)
    await expect(tab.getByRole('alert')).toContainText('no tenés permiso')
  }finally{
    await Promise.allSettled(contexts.map(context=>context.close()))
    if(eventId)sql(`delete from public.events where id='${eventId}';`)
    removeTestUsers(users.map(user=>user.id))
  }
})
