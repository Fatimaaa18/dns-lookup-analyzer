/** Pure command registry and selection helpers. No routing or DOM access. */
const definitions = [
  {id:'new-lookup', title:'New DNS lookup', description:'Return to the lookup form', icon:'plus', aliases:'home analyze domain query search start restart'},
  {id:'compare', title:'Compare DNS resolvers', description:'Open resolver comparison', icon:'network', aliases:'resolver compare latency performance google cloudflare quad9'},
  {id:'history', title:'Open search history', description:'Revisit previous lookup responses', icon:'clock', aliases:'history saved recent previous'},
  {id:'results', title:'View DNS results', description:'Open the current resource records', icon:'records', aliases:'records table answer results a aaaa mx ns cname txt'},
  {id:'constellation', title:'Open DNS Constellation', description:'Explore the current record graph', icon:'constellation', aliases:'constellation network graph nodes records visualization'},
  {id:'learn', title:'Explore DNS resolution', description:'Follow the educational resolution lesson', icon:'globe', aliases:'learn education root tld authoritative recursive resolver'},
  {id:'lab', title:'Open Atlas Lab — TTL Simulator', description:'Experiment with a simulated DNS cache', icon:'clock', aliases:'ttl cache caching time to live hit miss expiration lab simulator'},
  {id:'focus-search', title:'Focus domain search input', description:'Jump directly to the domain field', icon:'search', aliases:'focus input domain search type lookup'}
];
export const COMMANDS = Object.freeze(definitions.map(command=>Object.freeze(command)));

export function commandAvailability(id, {hasResults=false, hasRecords=false, lookupPending=false}={}) {
  if ((id === 'results' || id === 'constellation') && !hasResults) return 'Complete a successful or partial lookup first.';
  if (id === 'constellation' && !hasRecords) return 'The current response contains no records to visualize.';
  if (id === 'focus-search' && lookupPending) return 'A lookup is pending. Use New DNS lookup to cancel it.';
  return '';
}

export function filterCommands(query, context={}) {
  const tokens = String(query ?? '').toLowerCase().trim().split(/\s+/).filter(Boolean);
  return COMMANDS.filter(command=> {
    const haystack = `${command.title} ${command.description} ${command.aliases}`.toLowerCase();
    return tokens.every(token=>haystack.includes(token));
  }).map(command=>({...command, disabledReason:commandAvailability(command.id,context)}));
}

/** Wrap among enabled matches. Disabled matches remain visible and explained. */
export function moveSelection(matches, currentId, direction) {
  const ids = matches.filter(command=>!command.disabledReason).map(command=>command.id);
  if (!ids.length) return null;
  const index = ids.indexOf(currentId);
  if (index === -1) return direction < 0 ? ids.at(-1) : ids[0];
  return ids[(index+(direction < 0 ? -1 : 1)+ids.length)%ids.length];
}

export function isCommandShortcut(event) {
  return !event.isComposing && !event.altKey && !event.shiftKey && Boolean(event.ctrlKey) !== Boolean(event.metaKey) && String(event.key).toLowerCase() === 'k';
}
