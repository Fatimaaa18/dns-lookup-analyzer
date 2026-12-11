import {filterCommands, moveSelection, isCommandShortcut, commandAvailability, COMMANDS} from './command-model.js';

/** Native modal owns the top layer, inert background, and semantic dialog. */
export function initCommandPalette({dialog, trigger, getContext, execute, fallbackFocus}) {
  const doc = dialog.ownerDocument;
  const input = dialog.querySelector('#command-search');
  const list = dialog.querySelector('#command-list');
  const summary = dialog.querySelector('#command-summary');
  const empty = dialog.querySelector('#command-empty');
  const closeButton = dialog.querySelector('#command-close');
  const shortcut = trigger.querySelector('kbd');
  if (/Mac|iPhone|iPad/i.test(navigator.userAgentData?.platform || navigator.platform || '')) shortcut.textContent = '⌘ K';
  let matches = [], selected = null, opener = null, backdropDown = false;
  const handlers = new AbortController();
  const listen = (target,event,fn,options={})=>target.addEventListener(event,fn,{...options,signal:handlers.signal});

  function canFocus(node) {
    return node?.isConnected && node !== doc.body && node !== doc.documentElement && !node.matches(':disabled') && !node.closest('[hidden],[inert]') && node.getClientRects().length > 0;
  }
  function restore(previous) {
    if (canFocus(previous)) previous.focus({preventScroll:true});
    else { const fallback = fallbackFocus?.(); if (canFocus(fallback)) fallback.focus({preventScroll:true}); else trigger.focus({preventScroll:true}); }
  }
  function updateSelection({scroll=false}={}) {
    for (const row of list.children) {
      const active = row.dataset.commandId === selected;
      row.setAttribute('aria-selected',String(active));
      if (active) {
        input.setAttribute('aria-activedescendant',row.id);
        if(scroll) row.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
      }
    }
    if (!selected) input.removeAttribute('aria-activedescendant');
  }
  function refresh({reset=false}={}) {
    if (!dialog.open) return;
    matches = filterCommands(input.value,getContext());
    if(reset || !matches.some(c=>c.id===selected&&!c.disabledReason)) selected=moveSelection(matches,null,1);
    const fragment=doc.createDocumentFragment();
    for (const command of matches) {
      const row=doc.createElement('div'); row.className='command-option'; row.id=`command-option-${command.id}`;
      row.dataset.commandId=command.id; row.setAttribute('role','option'); row.setAttribute('aria-disabled',String(Boolean(command.disabledReason)));
      const icon=doc.createElementNS('http://www.w3.org/2000/svg','svg'); icon.setAttribute('class','icon command-icon'); icon.setAttribute('aria-hidden','true');
      const use=doc.createElementNS('http://www.w3.org/2000/svg','use'); use.setAttribute('href',`#i-${command.icon}`); icon.append(use);
      const copy=doc.createElement('span'); copy.className='command-option-copy';
      const title=doc.createElement('strong'); title.textContent=command.title;
      const detail=doc.createElement('small'); detail.textContent=command.disabledReason || command.description;
      copy.append(title,detail);
      const marker=doc.createElement('span'); marker.className='command-marker'; marker.setAttribute('aria-hidden','true'); marker.textContent=command.disabledReason?'Unavailable':'↵';
      row.append(icon,copy,marker); fragment.append(row);
    }
    list.replaceChildren(fragment);
    empty.hidden=matches.length>0;
    const available=matches.filter(c=>!c.disabledReason).length;
    const message=matches.length===0?'No matching commands.':`${matches.length} ${matches.length===1?'command':'commands'} · ${available} available`;
    if(summary.textContent!==message)summary.textContent=message;
    if(reset)list.scrollTop=0;
    updateSelection();
  }
  function open() {
    if(dialog.open || doc.querySelector('dialog[open]'))return false;
    opener=doc.activeElement; backdropDown=false;
    input.value=''; selected=null;
    dialog.showModal(); trigger.setAttribute('aria-expanded','true');
    refresh({reset:true}); input.focus({preventScroll:true});
    return true;
  }
  function close({restoreFocus=true}={}) {
    if(!dialog.open)return;
    const previous=opener; opener=null; backdropDown=false;
    dialog.close(); trigger.setAttribute('aria-expanded','false');
    if(restoreFocus)restore(previous);
  }
  function run(id) {
    if(!dialog.open || !COMMANDS.some(c=>c.id===id))return;
    // Re-evaluate at execution: a pending request may have settled while open.
    if(commandAvailability(id,getContext())){refresh();input.focus({preventScroll:true});return;}
    close({restoreFocus:false}); execute(id);
  }
  function outside(event) {
    if(event.target!==dialog)return false;
    const rect=dialog.getBoundingClientRect();
    return event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom;
  }
  listen(trigger,'click',open);
  listen(closeButton,'click',()=>close());
  listen(input,'input',()=>refresh({reset:true}));
  listen(list,'click',event=>{const row=event.target.closest('[data-command-id]');if(row)run(row.dataset.commandId);});
  listen(dialog,'pointerdown',event=>{backdropDown=outside(event);});
  listen(dialog,'pointercancel',()=>{backdropDown=false;});
  listen(dialog,'click',event=>{if(backdropDown&&outside(event))close();backdropDown=false;});
  listen(dialog,'cancel',event=>{event.preventDefault();close();});
  listen(dialog,'close',()=>{if(!dialog.open){trigger.setAttribute('aria-expanded','false');if(opener){const previous=opener;opener=null;restore(previous);}}});
  listen(dialog,'keydown',event=>{
    if(event.isComposing)return;
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();return;}
    if(event.key==='Tab'){
      // Exactly two tab stops: input owns active-descendant navigation.
      event.preventDefault(); (doc.activeElement===input?closeButton:input).focus({preventScroll:true}); return;
    }
    if(event.key==='ArrowDown'||event.key==='ArrowUp'){
      event.preventDefault(); input.focus({preventScroll:true});selected=moveSelection(matches,selected,event.key==='ArrowDown'?1:-1);updateSelection({scroll:true});return;
    }
    if(event.key==='Enter'&&doc.activeElement===input){event.preventDefault();event.stopPropagation();if(!event.repeat&&selected)run(selected);}
  });
  listen(doc,'keydown',event=>{
    if(!isCommandShortcut(event)||event.defaultPrevented)return;
    // Do not stack dialogs; avoid browser find or form side effects for our shortcut.
    event.preventDefault();event.stopPropagation();
    if(event.repeat)return;
    if(dialog.open){close();return;}
    open();
  },{capture:true});
  return {open,close,refresh,destroy(){close();handlers.abort();}};
}
