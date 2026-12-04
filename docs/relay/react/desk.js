'use strict';

(() => {
  const h = React.createElement;
  const stories = [
    { id: 'RN-41', title: 'Ferry timetable enters its spring schedule', note: 'Confirm the 07:20 sailing against the harbour notice.' },
    { id: 'RN-58', title: 'Library extends reading room hours', note: 'The extra opening hour applies to the reading room only.' },
    { id: 'RN-73', title: 'City archive opens its new reading gallery', note: 'The gallery opens on Thursday. The research desk keeps its existing hours.' }
  ];
  const feeds = [
    { id: 'original', title: 'Restore original order', priorities: [30, 20, 10] },
    { id: 'lead', title: 'Apply priority update', priorities: [30, 40, 10] },
    { id: 'tie', title: 'Apply tied priorities', priorities: [30, 30, 10] }
  ];
  const sentence = ids => ids.length ? ids.join(', ') : 'None';

  function StoryRow({story, priority, recordIntent}) {
    const [expanded, setExpanded] = React.useState(false);
    function toggle() {
      const next = !expanded;
      setExpanded(next);
      recordIntent(story.id, next);
    }
    return h('li', {'data-story':story.id},
      h('div', {className:'slug'}, h('span', null,story.id), h('span', null,'Priority '+priority)),
      h('h3', null, story.title),
      h('button', {className:'note-button', 'aria-expanded':expanded, 'aria-controls':'note-'+story.id, onClick:toggle},
        (expanded ? 'Close note for ' : 'Open note for ')+story.id),
      h('p', {className:'note', id:'note-'+story.id, 'data-note':story.id, hidden:!expanded},story.note)
    );
  }

  function Queue({build}) {
    const [feed, setFeed] = React.useState(feeds[0]);
    const [intent, setIntent] = React.useState([]);
    const [feedCount, setFeedCount] = React.useState(0);
    const [observations, setObservations] = React.useState([]);
    const list = React.useRef(null);
    const rows = stories.map((story,i) => ({story, priority:feed.priorities[i]}))
      .sort((a,b)=>b.priority-a.priority || a.story.id.localeCompare(b.story.id));
    function recordIntent(id, opened) {
      setIntent(previous => opened ? [...new Set([...previous,id])].sort() : previous.filter(x=>x!==id));
    }
    function applyFeed(next) {
      setFeed(next);
      setFeedCount(count=>count+1);
    }
    function observe() {
      const displayed = [...list.current.querySelectorAll('[data-note]:not([hidden])')].map(n=>n.dataset.note).sort();
      setObservations(previous=>[...previous, {feed:feed.id, sequence:feedCount,
        expected:[...intent], displayed, matches:JSON.stringify(displayed)===JSON.stringify(intent)}]);
    }
    return h(React.Fragment,null,
      h('div',{className:'board'},
        h('section',{className:'queue', 'aria-labelledby':'queue-title'},
          h('h2',{id:'queue-title'},'Priority queue'),
          h('p',{className:'instructions'},'Each row carries its permanent story identifier. Higher priority appears first. Ties use the story identifier.'),
          h('ol',{ref:list},rows.map(({story,priority},index) => h(StoryRow,{
            key: build==='original' ? index : story.id, story, priority, recordIntent
          })))
        ),
        h('section',{className:'operations','aria-labelledby':'update-title'},
          h('h2',{id:'update-title'},'Feed controls'),
          h('p',null,'The priority update raises RN-58 from 20 to 40. Tied priorities give RN-41 and RN-58 a score of 30.'),
          h('div',{className:'buttons'}, [feeds[1],feeds[2],feeds[0]].map(next=>h('button',{key:next.id,'data-feed':next.id,onClick:()=>applyFeed(next)},next.title))),
          h('p',{className:'counter',role:'status'},feedCount === 0 ? 'Initial order. No feed updates applied.' :
            'Updates applied: '+feedCount+'. Current queue: '+rows.map(x=>x.story.id).join(', ')+'.'),
          h('h2',null,'Operator record'),
          h('p',{'data-intent':true},'Editor requested open: '+sentence(intent)+'.'),
          h('button',{className:'capture',onClick:observe},'Record observation')
        )
      ),
      h('section',{className:'observations','aria-labelledby':'observations-title'},
        h('h2',{id:'observations-title'},'Recorded observations'),
        h('span',{className:'reader-status',role:'status'},observations.length ? 'Observation '+observations.length+' recorded.' : ''),
        observations.length ? h('ol',null,observations.map((entry,i)=>h('li',{key:i,'data-result':entry.matches?'match':'mismatch'},
          h('strong',null, entry.matches ? 'Story selection preserved' : 'Story selection changed'),
          h('span',null,'After '+entry.sequence+' feed updates · '+entry.feed),
          h('span',null,'Requested: '+sentence(entry.expected)+'. Displayed: '+sentence(entry.displayed)+'.')
        ))) : h('p',null,'Record an observation to preserve the requested story and the note visible on screen at that moment.')
      )
    );
  }

  function Desk() {
    const [build,setBuild] = React.useState('original');
    const [trial,setTrial] = React.useState(0);
    return h(React.Fragment,null,
      h('fieldset',null,h('legend',null,'Select the production build'),
        h('div',{className:'choice'},[
          ['original','Incident build'],['candidate','Candidate repair']
        ].map(([id,label])=>h('label',{key:id}, h('input',{type:'radio',name:'build',value:id,checked:id===build,onChange:()=>setBuild(id)}),label)),
        h('button',{className:'restart',onClick:()=>setTrial(n=>n+1)},'Restart current build'))),
      h(Queue,{key:build+'-'+trial,build})
    );
  }
  ReactDOM.createRoot(document.getElementById('exhibit')).render(h(Desk));
})();
