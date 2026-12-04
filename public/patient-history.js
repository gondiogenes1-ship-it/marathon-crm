import {DailyUI} from './daily.js?v=20261019-0110';
import {patientCoverages,coverageLabel,patientPhoneNumber} from './coverage.js?v=20261027-0120';

export function createPatientHistory(ctx){
 const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
 const button=(text,fn)=>{const b=el('button',text,'s');b.type='button';b.addEventListener('click',fn);return b;};
 let generation=0,parent=null,patient=null,kind='clinic',page=0,pages=[null],next=null,loading=false,view=null,filters={},therapies=[];
 const isSaldo=()=>ctx.saldoActive?.()===true;
 const locked=()=>loading||!!ctx.isBusy?.();
 function reset(){++generation;parent=null;patient=null;view=null;loading=false;filters={};}
 function age(birth){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(birth||''))return '';
  const today=DailyUI.today(),years=Number(today.slice(0,4))-Number(birth.slice(0,4))-(today.slice(5)<birth.slice(5)?1:0);
  return years>=0&&years<130?years+' años · '+birth.split('-').reverse().join('/'):birth;
 }
 function sync(){if(!view)return;view.previous.disabled=locked()||page===0;view.next.disabled=locked()||!next;view.refresh.disabled=locked();for(const [key,b]of Object.entries(view.tabs)){b.disabled=locked();b.setAttribute('aria-pressed',String(kind===key));}view.filterBox.querySelectorAll('select,input').forEach(s=>s.disabled=locked());}
 function fichaFields(p){
  const insurances=patientCoverages(p).map(c=>(ctx.getCatalog().find(o=>o.id===c.obra_social_id)?.name||c.obra_social_id)+(c.afiliado?' · N.º '+c.afiliado:''));
  return [['Obras sociales / afiliados',insurances.join(' / ')||'Sin obra social'],['Médico de cabecera',p.medico],['Teléfono',p.telefono],['Correo',p.email],['Domicilio',[p.domicilio,p.localidad,p.provincia].filter(Boolean).join(', ')],['Observaciones',p.observaciones]];
 }
 let fichaToken=0;
 async function downloadDocument(doc,status){
  try{
   const blob=await ctx.getApi().storageDownload(doc.storage_path);
   const url=URL.createObjectURL(new Blob([blob],{type:'application/octet-stream'})),a=el('a');a.href=url;a.download=doc.nombre;a.click();
   setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(e){status.textContent='No se pudo descargar «'+doc.nombre+'». '+e.message;}
 }
 async function printFicha(p){
  const token=++fichaToken;
  let dialog=document.getElementById('patient-ficha-print');
  if(!dialog){dialog=el('dialog');dialog.id='patient-ficha-print';document.getElementById('workspace').append(dialog);}
  dialog.replaceChildren();
  const title=el('h2','Ficha del paciente');title.id='patient-ficha-print-title';dialog.setAttribute('aria-labelledby','patient-ficha-print-title');
  const identity=el('div');identity.append(el('h3',[p.apellido,p.nombre,p.segundo_nombre].filter(Boolean).join(' ')),el('p','DNI '+p.dni+(age(p.nacimiento)?' · '+age(p.nacimiento):''),'patient-id'));
  const grid=el('dl',undefined,'patient-ficha-grid');
  for(const [label,value]of fichaFields(p)){const box=el('div');box.append(el('dt',label),el('dd',value||'—'));grid.append(box);}
  const docsBox=el('div',undefined,'patient-ficha-docs');docsBox.append(el('h3','Archivos guardados'),el('p','Cargando archivos guardados…'));
  const status=el('p');status.setAttribute('role','status');
  dialog.append(title,identity,grid,docsBox,el('p','Generado el '+DailyUI.today().split('-').reverse().join('/'),'subtitle'));
  dialog.append(button('Descargar PDF',()=>window.print()),button('Cerrar',()=>dialog.close()),status);
  if(!dialog.open)dialog.showModal();
  try{
   const r=await ctx.getApi().rpc('marathon_document_list',{p_dni:p.dni,p_after:null,p_limit:50});
   if(token!==fichaToken||!dialog.isConnected)return;
   const ready=r.rows.filter(d=>d.estado==='LISTO');
   docsBox.replaceChildren(el('h3','Archivos guardados'));
   if(!ready.length){docsBox.append(el('p','El paciente no tiene archivos guardados.'));return;}
   const list=el('ul');
   for(const doc of ready){
    const item=el('li');item.append(el('span',doc.nombre+' '));
    if(doc.storage_path)item.append(button('Descargar',()=>downloadDocument(doc,status)));
    else if(doc.legacy_url){const a=el('a','Abrir enlace conservado');a.href=doc.legacy_url;a.target='_blank';a.rel='noopener noreferrer';item.append(a);}
    list.append(item);
   }
   docsBox.append(list);
   const downloadable=ready.filter(d=>d.storage_path);
   if(downloadable.length>1)docsBox.append(button('Descargar todos los archivos',async()=>{for(const doc of downloadable){await downloadDocument(doc,status);}}));
  }catch(e){if(token===fichaToken&&dialog.isConnected)docsBox.replaceChildren(el('h3','Archivos guardados'),el('p','No se pudieron cargar los archivos guardados. '+e.message));}
 }
 function renderSummary(summary){
  view.summary.replaceChildren();
  const financial=isSaldo()?[['Deuda clínica total',DailyUI.money(Number(summary.clinical_debt||0)+Number(summary.bonus_debt||0))],['Saldo a favor',DailyUI.money(summary.saldo_disponible??summary.advance_available??0)],['Sesiones y cuotas',DailyUI.money(summary.clinical_debt)],['Bonos iniciales',DailyUI.money(summary.bonus_debt||0)],['Ortopedia · cuenta aparte',DailyUI.money(summary.ortho_debt)]]:[['Saldo total',DailyUI.money(summary.debt)],['Saldo clínico',DailyUI.money(summary.clinical_debt)],['Saldo ortopedia',DailyUI.money(summary.ortho_debt)],['Saldo bonos',DailyUI.money(summary.bonus_debt||0)],['Anticipos disponibles',DailyUI.money(summary.advance_available||0)]];
  for(const [label,value]of [...financial,['Sesiones presentes',summary.present],['Turnos futuros pendientes',summary.upcoming],['Unidades por devolver',summary.rental_units]]){
   const card=el('article',undefined,'patient-stat');card.append(el('span',label),el('strong',String(value??0)));view.summary.append(card);
  }
 }
 function renderRows(rows){
  view.rows.replaceChildren();
  if(!rows.length){const withFilter=Object.keys(filters).length>0;view.rows.append(el('p',(kind==='clinic'?'No hay turnos registrados para este paciente.':kind==='advance'?'No hay anticipos registrados para este paciente.':kind==='bonus'?'No hay bonos registrados para este paciente.':kind==='cash'?'No hay movimientos de caja registrados para este paciente.':'No hay operaciones de ortopedia registradas para este paciente.').replace('.',withFilter?' con ese filtro.':'.')));return;}
  if(kind==='clinic'){
   const body=DailyUI.table(view.rows,['Fecha / hora','Terapia / profesional','Sede','Estado','Cobertura','Importe','Cobrado neto','Saldo exigible','Acción']);
   for(const t of rows){const therapy=el('div');therapy.append(el('strong',t.terapia),el('small',t.profesional));
    const debt=el('span',DailyUI.money(t.debt),Number(t.debt)>0?'ui-debt':'');
    const actions=el('div',undefined,'row-actions');actions.append(button('Ver en agenda',()=>ctx.onAgenda(t)));
    if(t.estado!=='CANCELADO')actions.append(button('Cancelar turno',()=>ctx.onCancelTurn({...t,paciente:[patient.apellido,patient.nombre,patient.segundo_nombre].filter(Boolean).join(' ')})));
    DailyUI.row(body,[t.fecha+' · '+String(t.hora).slice(0,5),therapy,t.sede,t.estado+(t.attendance_auto?' · Automático':''),coverageLabel(t.coverage),DailyUI.money(t.importe),DailyUI.money(t.paid),debt,actions],{id:t.id});
   }
  }else if(kind==='ortho'){
   const body=DailyUI.table(view.rows,['Fecha / hora','Operación','Producto','Sede','Cantidad','Por devolver','Devolución prevista','Importe','Cobrado neto','Saldo']);
   for(const o of rows)DailyUI.row(body,[o.fecha+' · '+String(o.hora).slice(0,5),o.tipo+(o.anulada?' (Anulada)':''),o.producto,o.sede,o.cantidad,o.tipo==='ALQUILER'?o.pending:'—',o.devolucion_prevista||'—',DailyUI.money(o.importe_total)+(o.discount_rate!=null?' · Desc. '+o.discount_rate+'% ('+DailyUI.money(o.discount_amount)+')':''),DailyUI.money(o.paid),DailyUI.money(o.debt)],{id:o.id});

  }else if(kind==='advance'){
   view.rows.append(el('p',isSaldo()?'Este es el historial anterior a la conversión. El saldo actual se consulta en la cuenta del paciente.':'El anticipo se aplica a sesiones presentes de la misma sede y, si se indicaron, de la misma terapia y profesional. El ingreso ya figura en Caja; aplicarlo no duplica el cobro.','subtitle'));
   const body=DailyUI.table(view.rows,['Fecha / hora','Sede / destino','Recibido',isSaldo()?'Disponible al convertir':'Disponible','Acciones']);
   for(const a of rows){const actions=el('div',undefined,'row-actions');actions.append(button('Historial del anticipo',()=>ctx.onAdvance('history',a.id)));if(!isSaldo()&&Number(a.available)>0)actions.append(button('Reintegrar disponible',()=>ctx.onAdvance('refund',a.id)));DailyUI.row(body,[a.fecha+' · '+String(a.hora).slice(0,5),a.sede+' · '+a.terapia+' · '+a.profesional,DailyUI.money(a.importe),DailyUI.money(a.available),actions],{id:a.id});}


  }else if(kind==='cash'){
   const body=DailyUI.table(view.rows,['Fecha / hora','Origen · Tipo','Categoría / asociado','Medio','Importe','Estado']);
   for(const m of rows){const cat=el('div');cat.append(el('strong',m.category_label||'—'),el('small',m.associated||'Sin asociación'));
    const amount=el('span',DailyUI.money(m.monto),['EGRESO','REINTEGRO'].includes(m.tipo)?'ui-debt':'');
    const estado=m.compensacion_de?'Contrasiento':(m.reversed?'Anulado (con contrasiento)':'—');
    DailyUI.row(body,[m.fecha+' · '+String(m.hora).slice(0,5),m.origen+' · '+m.tipo,cat,m.medio,amount,estado],{id:m.id});}
  }else{
   view.rows.append(el('p',isSaldo()?'Los pagos del bono se registran con el formulario único. Anular un bono libera su pago al saldo sin devolver dinero de Caja.':'Cancelar o reprogramar turnos no anula el bono. Los bonos se cobran por separado de las sesiones.','subtitle'));
   const body=DailyUI.table(view.rows,['Registro / primera sesión','Terapia / sede','Estado','Bono único','Cobrado neto','Saldo','Acciones']);
   for(const b of rows){const actions=el('div',undefined,'row-actions');if(b.estado==='ACTIVO'){if(Number(b.debt)>0)actions.append(button('Cobrar bono',()=>ctx.onBonus('pay',b.id)));if(!isSaldo()&&Number(b.paid)>0)actions.append(button('Reintegrar bono',()=>ctx.onBonus('refund',b.id)));if(isSaldo()||Number(b.paid)<=0)actions.append(button('Anular bono',()=>ctx.onBonus('cancel',b.id)));}actions.append(button('Historial del bono',()=>ctx.onBonus('history',b.id)));DailyUI.row(body,[b.fecha+' · Primera: '+b.primera_fecha+' · '+b.sesiones+' sesiones',b.terapia+' · '+b.sede+' · '+b.profesional,b.estado,DailyUI.money(b.importe),DailyUI.money(b.paid),DailyUI.money(b.debt),actions],{id:b.id});}
  }
 }
 async function load(){
  if(!parent||!patient)return;const token=++generation,target=parent,v=view;loading=true;v.error.textContent='';v.rows.replaceChildren(el('p','Cargando historial…'));v.info.textContent='';sync();
  try{
   const data=await ctx.getApi().rpc('marathon_patient_history',{p_dni:patient.dni,p_kind:kind,p_after:pages[page],p_limit:25,p_filters:filters});
   if(token!==generation||!target.isConnected)return;
   next=data.next;renderSummary(data.summary);renderRows(data.rows);
   const withFilter=Object.keys(filters).length>0,noun=kind==='clinic'?'turnos':kind==='ortho'?'operaciones':kind==='bonus'?'bonos':kind==='cash'?'movimientos':'anticipos',total=data.total??data.rows.length;
   v.info.textContent=total+' '+noun+(withFilter?' con este filtro':' en total')+' · '+data.rows.length+' en esta página. Los saldos incluyen todo el historial. Ausentes y cancelados no generan deuda clínica.';
   v.page.textContent='Página '+(page+1);
  }catch(e){if(token===generation&&target.isConnected){next=null;v.rows.replaceChildren();v.error.textContent='No se pudo cargar el historial. '+e.message;}}
  finally{if(token===generation){loading=false;sync();}}
 }
 async function mount(target,p){
  reset();const token=generation;parent=target;patient=p;kind='clinic';page=0;pages=[null];next=null;filters={};target.replaceChildren();
  try{therapies=(await ctx.getApi().rpc('marathon_agenda_options')).therapies||[];}catch{therapies=[];}
  if(token!==generation||!target.isConnected)return;
  const header=el('div',undefined,'detail-head'),identity=el('div');identity.append(el('h2',[p.apellido,p.nombre,p.segundo_nombre].filter(Boolean).join(' ')),el('p','DNI '+p.dni+(age(p.nacimiento)?' · '+age(p.nacimiento):''),'patient-id'));
  header.append(identity,button('Cerrar ficha',()=>ctx.onClose()));target.append(header);
  const actions=el('div',undefined,'patient-quick-actions');for(const [label,fn]of [['Editar ficha',()=>ctx.onEdit(p)],['Descargar ficha (PDF)',()=>printFicha(p)],['Reservar turno',()=>ctx.onBook(p)],['Agregar a lista de espera',()=>ctx.onWait(p)],['Cuenta clínica',()=>ctx.onAccount(p.dni)],...(isSaldo()?[['Registrar movimiento',()=>ctx.onSaldo(p.dni)],['Historial de saldo',()=>ctx.onSaldoHistory(p.dni)]]:[['Recibir anticipo',()=>ctx.onAdvance('deposit',p.dni)],['Aplicar anticipos a deuda',()=>ctx.onAdvance('apply',p.dni)]]),['Documentos',()=>ctx.onDocuments(p.dni)]])actions.append(button(label,fn));target.append(actions);
  const ficha=el('dl',undefined,'patient-ficha-grid');
  for(const [label,value]of fichaFields(p)){const box=el('div');box.append(el('dt',label),el('dd',value||'—'));ficha.append(box);}target.append(ficha);
  const whatsapp=patientPhoneNumber(p.telefono);if(whatsapp){const link=el('a','Abrir WhatsApp');link.href='https://wa.me/'+whatsapp;link.target='_blank';link.rel='noopener noreferrer';link.className='s';link.setAttribute('aria-label','Abrir WhatsApp del paciente');target.append(link);}
  const summary=el('div',undefined,'patient-stats');summary.setAttribute('aria-label','Resumen del paciente');target.append(summary);
  const controls=el('div',undefined,'patient-history-controls'),tabs={};
  const filterBox=el('div',undefined,'patient-history-filters');
  function renderFilters(){
   filterBox.replaceChildren();
   const onChange=()=>{if(locked())return;page=0;pages=[null];next=null;load();};
   const addSelect=(labelText,options,key)=>{
    const label=el('label',labelText),select=el('select');
    for(const [value,text]of options){const o=el('option',text);o.value=value;select.append(o);}
    select.value=filters[key]||'';
    select.addEventListener('change',()=>{if(select.value)filters[key]=select.value;else delete filters[key];onChange();});
    label.append(select);filterBox.append(label);
   };
   if(kind==='clinic')addSelect('Estado',[['','Todos los estados'],['PENDIENTE','Pendiente'],['PRESENTE','Presente'],['AUSENTE','Ausente'],['CANCELADO','Cancelado']],'estado');
   if(kind==='bonus')addSelect('Estado',[['','Todos los estados'],['ACTIVO','Activo'],['ANULADO','Anulado']],'estado');
   if(kind==='ortho')addSelect('Tipo',[['','Todos los tipos'],['VENTA','Venta'],['ALQUILER','Alquiler'],['COMPRA','Compra'],['AJUSTE_POSITIVO','Ajuste positivo'],['AJUSTE_NEGATIVO','Ajuste negativo'],['DEVOLUCION','Devolución']],'tipo');
   if(kind==='clinic'||kind==='bonus'||kind==='advance')addSelect('Terapia',[['','Todas las terapias'],...therapies.map(t=>[t.id,t.label])],'therapy');
   if(kind==='cash'){
    const fromLabel=el('label','Desde'),fromInput=el('input');fromInput.type='date';fromInput.autocomplete='off';fromInput.value=filters.from||'';
    const toLabel=el('label','Hasta'),toInput=el('input');toInput.type='date';toInput.autocomplete='off';toInput.value=filters.to||'';
    const apply=()=>{if(fromInput.value)filters.from=fromInput.value;else delete filters.from;if(toInput.value)filters.to=toInput.value;else delete filters.to;onChange();};
    fromInput.addEventListener('change',apply);toInput.addEventListener('change',apply);
    fromLabel.append(fromInput);toLabel.append(toInput);filterBox.append(fromLabel,toLabel);
   }
  }
  for(const [key,label]of [['clinic','Historial clínico'],['cash','Movimientos de caja'],['ortho','Historial de ortopedia'],['bonus','Bonos iniciales'],['advance',isSaldo()?'Anticipos históricos':'Anticipos']]){tabs[key]=button(label,()=>{if(locked())return;kind=key;page=0;pages=[null];next=null;filters={};renderFilters();load();});controls.append(tabs[key]);}
  const refresh=button('Actualizar historial',()=>{if(locked())return;page=0;pages=[null];load();});controls.append(refresh);target.append(el('h3','Cuenta e historial'),controls,filterBox);
  renderFilters();
  const error=el('p');error.setAttribute('role','alert');const info=el('p',undefined,'subtitle'),rows=el('div'),pager=el('div',undefined,'pager'),pageLabel=el('span','Página 1');
  const previous=button('Página anterior',()=>{if(!locked()&&page>0){page--;load();}}),nextButton=button('Página siguiente',()=>{if(!locked()&&next){pages=pages.slice(0,page+1);pages.push(next);page++;load();}});
  pager.append(previous,pageLabel,nextButton);target.append(error,info,rows,pager);view={summary,tabs,refresh,error,info,rows,previous,next:nextButton,page:pageLabel,filterBox};
  await load();
 }
 return{mount,reset,sync,reload:()=>{page=0;pages=[null];return load();}};
}
