import {townAccountsSummary} from './town-accounts-summary.mjs';

const day = value => new Date(value).toLocaleString();
const stages = {file:'Filed',renew:'Renewal filed',route:'Routed',inspect:'Inspection',decide:'Decision',
  appeal:'Appeal filed',resolve:'Appeal decision',publish:'Notice published'};
const duties = {inspect:'Inspection',decide:'Decision',resolve:'Appeal review'};

export function mount(host) {
  const doc = host.document ?? document;
  const subject = host.storage.signedInSubject();
  const element = doc.createElement('section');
  element.className = 'window-content';
  const root = element.attachShadow({mode:'open'});
  function el(tag, text) {
    const node = doc.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  }
  const stylesheet = el('link');
  stylesheet.rel='stylesheet'; stylesheet.href=new URL('./style.css', import.meta.url);
  const main=el('main'), heading=el('h1','Town Clerk'), body=el('div'), status=el('p');
  status.setAttribute('role','status');
  const page=el('div');page.className='page';
  main.append(heading, status, body); page.append(main);root.append(stylesheet,page);
  let closed=false, busy=false;
  const controller=new AbortController();
  const active=()=>!closed && subject && subject===host.storage.signedInSubject();
  async function call(operation, fields={}) {
    const ctx=await host.storage.accountFileContext();
    if (!active() || !ctx?.valid()) throw Error('Sign in again to open this case.');
    const result=await ctx.files.request(operation,{resource:'town-clerk', ...fields});
    if (!active() || !ctx.valid()) throw Error('Sign in again to open this case.');
    return result;
  }
  async function run(fn) {
    if (busy || closed) return;
    busy=true; body.inert=true; status.textContent='';
    try { await fn(); }
    catch (error) { if (!closed) status.textContent=error.message || 'The case could not be opened.'; }
    finally { busy=false; body.inert=false; }
  }
  function button(label, fn) {
    const b=el('button',label); b.type='button'; b.onclick=()=>void run(fn); return b;
  }
  function input(label, options={}) {
    const widget=options.choices ? el('select') : el(options.multiline ? 'textarea' : 'input');
    if (options.choices) for (const [value,title] of options.choices) widget.add(new Option(title,value));
    else if (!options.multiline) widget.type=options.type || 'text';
    if (options.max) widget.maxLength=options.max;
    widget.required=options.required!==false;
    if (options.pattern) widget.pattern=options.pattern;
    const wrap=el('label'),caption=el('span',label);
    caption.id='label-'+crypto.randomUUID();
    widget.setAttribute('aria-labelledby',caption.id);
    wrap.append(caption,widget);
    return {wrap,widget};
  }
  function form(title,fields,submit,save,onCancel) {
    const f=el('form'); f.append(el('h2',title));
    for (const field of Object.values(fields)) f.append(field.wrap);
    const actions=el('div'); actions.className='actions';
    const send=el('button',submit);send.type='submit';
    actions.append(send,button('Cancel',onCancel)); f.append(actions);
    f.onsubmit=event=>{
      event.preventDefault();
      const values=Object.fromEntries(Object.entries(fields).map(([key,{widget}])=>[key,widget.value]));
      void run(()=>save(values));
    };
    body.replaceChildren(f);
    return f;
  }
  function entryText(e) {
    switch(e.action) {
      case 'file': case 'renew': return e.request;
      case 'route': return duties[e.duty]+' assigned to '+(e.assigneeName || e.assignee);
      case 'inspect': return (e.passed?'Passed. ':'Requires attention. ')+e.findings;
      case 'decide': case 'resolve': return (e.granted?'Granted. ':'Declined. ')+e.reason;
      case 'appeal': return e.grounds;
      case 'publish': return e.notice;
    }
  }
  async function dashboard() {
    const data=await call('dashboard');
    const actions=el('div'); actions.className='actions';
    const open=data.offices.filter(o=>o.accepting);
    if (open.length) actions.append(button('File a petition',()=>newCase(open,'petition')),
      button('Apply for a permit',()=>newCase(open,'permit')));
    actions.append(button('Public accounts',()=>publicAccounts()),button('Open by reference',()=>form('Open a case',
      {id:input('Case reference',{max:36})},'Open case',v=>openCase(v.id.trim()),dashboard)));
    for (const office of data.offices.filter(o=>o.manager && !o.accepting))
      actions.append(button('Open intake for '+office.name,async()=>{await call('open-office',{town:office.id});await dashboard();}));
    body.replaceChildren(actions,el('h2','My cases'));
    if (!data.cases.length) body.append(el('p','Your filed and assigned cases will appear here.'));
    for (const c of data.cases) {
      const row=el('div');row.className='case-row';
      row.append(button(c.title,()=>openCase(c.id)),el('span',c.kind+' · '+stages[c.action])); body.append(row);
    }
    body.append(el('h2','Public notices'));
    if (!data.notices.length) body.append(el('p','No published notices.'));
    for (const n of data.notices) {
      const notice=el('article');notice.append(el('strong',n.town),el('p',n.text),el('small',day(n.at)));body.append(notice);
    }
  }
  async function readAccounts(query) {
    const response=await fetch('/api/town-accounts?'+new URLSearchParams(query),
      {credentials:'omit',signal:controller.signal});
    if (!response.ok) throw Error('The published town accounts could not be opened.');
    return response.json();
  }
  async function publicAccounts(after) {
    const data=await readAccounts(after ? {after} : {});
    if (closed) return;
    body.replaceChildren(el('h2','Public town accounts'));
    if (subject) body.append(button('Back to Town Clerk',dashboard));
    if (after) body.append(button('Latest statements',()=>publicAccounts()));
    if (!data.statements.length) body.append(el('p','No town accounts have been published.'));
    for (const summary of data.statements) {
      const row=el('article');
      row.dataset.statement=summary.id;
      row.append(el('h3',summary.town),el('p',`${summary.starts} to ${summary.through} · Published ${day(summary.issuedAt)}`),
        button('Open statement',async()=>{
          const statement=await readAccounts({id:summary.id});
          if (closed) return;
          body.replaceChildren(button('Back to public accounts',()=>publicAccounts(after)),townAccountsSummary(doc,statement));
        }));
      body.append(row);
    }
    if (data.next) body.append(button('Older statements',()=>publicAccounts(data.next)));
  }
  function newCase(offices,kind) {
    const id=crypto.randomUUID(),reference=crypto.randomUUID();
    const fields={town:input('Town',{choices:offices.map(o=>[o.id,o.name])}),title:input('Subject',{max:160})};
    if (kind==='permit') fields.site=input('Site or market stall',{max:240});
    fields.request=input('Request',{multiline:true,max:6000});
    form(kind==='permit'?'Permit application':'New petition',fields,'File case',async v=>{
      await call('change',{town:v.town,case:id,reference,expected:0,
        command:{action:'file',kind,title:v.title,site:v.site || null,request:v.request}});
      await openCase(id);status.textContent='Filed. Case reference '+id;
    },dashboard);
  }
  function caseForm(c,action,title,fields,submit,command) {
    const reference=crypto.randomUUID();
    return form(title,fields,submit,async v=>{
      await call('change',{town:c.town,case:c.id,reference,expected:c.revision,command:{action,...command(v)}});
      await openCase(c.id);status.textContent=stages[action]+'.';
    },()=>openCase(c.id));
  }
  function decide(c,resolving) {
    const fields={outcome:input('Outcome',{choices:[['declined','Decline'],['granted','Grant']]}),
      reason:input('Reasons',{multiline:true,max:6000})};
    if (!resolving) fields.appealUntil=input('Appeal deadline (local time)',{type:'datetime-local'});
    const termFields=c.kind==='permit' ? {
      startsOn:input('Term starts',{type:'date'}),endsOn:input('Term ends',{type:'date'}),
      conditions:input('Permit conditions',{multiline:true,required:false,max:6000}),
      currency:input('Fee currency',{pattern:'[A-Z][A-Z0-9]{1,11}'}),fee:input('Local fee',{pattern:'[0-9]+([.][0-9]{1,8})?'})
    } : {};
    const f=caseForm(c,resolving?'resolve':'decide',resolving?'Hear appeal':'Record decision',
      {...fields,...termFields},resolving?'Record disposition':'Issue decision',v=>{
        const result={granted:v.outcome==='granted',reason:v.reason};
        if (!resolving) result.appealUntil=new Date(v.appealUntil).toISOString();
        if (result.granted && c.kind==='permit') result.terms=Object.fromEntries(Object.keys(termFields).map(k=>[k,v[k]]));
        return result;
      });
    function showTerms() {
      const show=fields.outcome.widget.value==='granted';
      for (const field of Object.values(termFields)) {field.wrap.hidden=!show;field.widget.disabled=!show;}
    }
    fields.outcome.widget.onchange=showTerms;showTerms();
    return f;
  }
  async function openCase(id) {
    const c=await call('open',{case:id});
    const current=c.history.filter(e=>e.number===c.number);
    const decision=current.find(e=>e.action==='decide'),appeal=current.find(e=>e.action==='appeal');
    const disposition=current.find(e=>e.action==='resolve');
    const back=button('All cases',dashboard);
    const description=el('p',c.townName+' · '+(c.kind==='permit'?'Permit':'Petition')+(c.site?' · '+c.site:''));
    const actions=el('div');actions.className='actions';
    if (c.manager) {
      const choices=[];
      if (!decision) {
        if(c.kind==='permit') choices.push(['inspect','Inspection']);
        choices.push(['decide','Decision']);
      }
      if (appeal && !disposition) choices.push(['resolve','Appeal review']);
      if (choices.length && c.staff.length) actions.append(button('Route case',()=>caseForm(c,'route','Route case',
        {duty:input('Duty',{choices}),assignee:input('Assign to',{choices:c.staff.map(s=>[s.id,s.name])})},
        'Assign duty',v=>v)));
      if (decision) actions.append(button('Publish notice',()=>caseForm(c,'publish','Public notice',
        {notice:input('Text approved for public release',{multiline:true,max:4000})},'Publish notice',v=>v)));
    }
    if (!decision && c.myDuties.includes('inspect')) actions.append(button('Record inspection',()=>caseForm(c,'inspect','Site inspection',
      {outcome:input('Inspection result',{choices:[['pass','Pass'],['revise','Requires attention']]}),
        findings:input('Findings',{multiline:true,max:6000})},'Save inspection',v=>({passed:v.outcome==='pass',findings:v.findings}))));
    if (!decision && c.myDuties.includes('decide')) actions.append(button('Record decision',()=>decide(c,false)));
    if (appeal && !disposition && c.myDuties.includes('resolve')) actions.append(button('Hear appeal',()=>decide(c,true)));
    if (c.isApplicant && decision && !appeal && new Date(decision.appealUntil)>=Date.now())
      actions.append(button('Appeal decision',()=>caseForm(c,'appeal','Appeal decision',
        {grounds:input('Grounds for appeal',{multiline:true,max:6000})},'Submit appeal',v=>v)));
    if (c.isApplicant && c.kind==='permit' && (disposition??decision)?.granted && (!appeal||disposition))
      actions.append(button('Apply to renew',()=>caseForm(c,'renew','Renew permit',
        {request:input('Renewal request',{multiline:true,max:6000})},'File renewal',v=>v)));
    body.replaceChildren(back,el('h2',c.title),description,actions,el('h3','Case history'));
    for (const e of c.history.toReversed()) {
      const item=el('article');item.append(el('strong',stages[e.action]),el('p',entryText(e)),
        el('small',(e.name || e.actor)+' · '+day(e.at)+' · Filing '+e.number));
      if (e.appealUntil) item.append(el('p','Appeal by '+day(e.appealUntil)));
      if (e.startsOn) item.append(el('p','Term '+e.startsOn+' to '+e.endsOn+' · '+e.fee+' '+e.currency),
        el('p',e.conditions || 'No additional conditions.'));
      body.append(item);
    }
    body.append(el('small','Case reference '+c.id));
  }
  void run(subject ? dashboard : ()=>publicAccounts());
  return {element,focus:()=>root.querySelector('button')?.focus(),dispose(){closed=true;controller.abort();root.replaceChildren();}};
}
