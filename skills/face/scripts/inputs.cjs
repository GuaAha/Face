'use strict';
// Local planning only. No upload, service call, billing or modification of input files.
const fs = require('node:fs');
const path = require('node:path');
const {parseArgs} = require('node:util');
const {createHash} = require('node:crypto');
const {tapnow, output} = require('./preset.json');
const emotions = require('./emotions.json');
const reference = name => path.join(__dirname, '../references', name);
const light = reference('studio-lighting.jpg');
const hash = p => createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const check = (ok, message) => { if (!ok) throw Error(message); };

function selectDirection({mode, emotion, direction}) {
  if (direction!==undefined) {
    check(emotion===undefined, 'Choose one --emotion or supply the entire custom direction with --direction.');
    check(direction.trim(), 'Supply a nonempty --direction.');
    return {direction:direction.trim()};
  }
  if (emotion!==undefined) {
    const key = emotion.trim();
    const id = Object.keys(emotions).find(k=>k===key || k===('0'+key) || emotions[k].name===key);
    check(id, 'Use --emotion 01 through 06 or an exact preset name.');
    const {name, direction} = emotions[id];
    return {emotion:{id,name}, direction};
  }
  // Older briefs may already specify a pose. Never reset an edit to a new expression.
  return {direction:mode==='edit'
    ? 'Preserve the base portrait’s head angle, gaze, expression and shoulder position except where the edit explicitly changes them.'
    : 'Follow the written pose and expression cues. Where unspecified, choose a subtle, near-frontal pose with natural eye contact and a spontaneous expression suited to the subject.'};
}

function prepare(args) {
  const {values, positionals} = parseArgs({args, allowPositionals:true, options:{
    mode:{type:'string',default:'original'}, count:{type:'string'},
    emotion:{type:'string'}, direction:{type:'string'},
    brief:{type:'string'}, id:{type:'string',multiple:true}
  }});
  const {mode, count, brief, id:ids} = values;
  check(['original','blend','edit'].includes(mode), 'Use --mode original, blend or edit.');
  const {emotion, direction} = selectDirection(values);
  check(count===undefined || (!positionals.length && /^\d+$/.test(count) &&
    Number.isSafeInteger(Number(count))), 'Use either input files or --count N.');
  const lightHash = hash(light);
  // Source portraits stay out of original-mode uploads, even with legacy invocations.
  const prior = mode==='original' ? [] :
    positionals.map(p=>path.resolve(p)).filter(p=>hash(p)!==lightHash);
  const preceding = mode==='original' ? 0 : (count===undefined ? prior.length : Number(count));
  check(mode==='original' || preceding>0, 'Supply appearance pictures for blend or the approved base for edit.');
  check(preceding<14, 'Nano Banana 3 supports up to 14 inputs including the final lighting image.');
  const lightingIndex = preceding+1;
  const paths = preceding===prior.length ? [...prior,light] : undefined;
  const group = preceding===1 ? 'Image 1' : 'Images 1 through '+preceding;
  const subjectRole = {
    original:'Create one original, lifelike studio casting portrait. Invent a distinct person. Use the written description alone for facial anatomy, proportions, complexion and styling. The only attached image supplies light, with no influence on identity.',
    blend:'Create one new, coherent person with independent facial proportions. Use '+group+' as broad appearance guidance alongside the written design. Avoid reproducing any individual face or assembling borrowed facial parts.',
    edit:'Edit the approved portrait in Image 1. Preserve this person’s identity and all details outside the requested changes.'+
      (preceding>1 ? ' Use the additional references before the lighting image only for the specified changes.' : '')
  }[mode];
  const lightingRole = 'Image '+lightingIndex+' (the final attachment) is strictly a lighting reference. '+
    'Match its soft frontal illumination, catchlights, highlight placement and intensity, delicate reflected light along both cheeks and jaw, and the shadow gradient from chin to neck. '+
    'Do not transfer the lighting model’s identity, face shape, skin tone, eyebrows, hair, facial markings, clothing, pose or framing. Preserve the requested anatomy, styling, accessories and headroom.';
  const framing = 'Deliver one full-bleed vertical '+tapnow.aspect_ratio+' '+tapnow.resolution+
    ' photograph for a '+output.width+' × '+output.height+' px final portrait. '+
    'Center the head and neck in the frame. Keep the camera at eye level with natural 85 mm portrait perspective. '+
    'Include all hair, face, neck, shoulders and upper chest. Leave clear background above the highest hair tips equal to '+
    Math.round(output.headroom*100)+'% of frame height. Keep both eyes in focus. No collage, text, watermark, border or interface.';
  const request = {...tapnow};
  if (brief!==undefined) {
    const subject = fs.readFileSync(brief==='-' ? 0 : brief,'utf8').trim();
    check(subject.length, 'Supply the written portrait description or edit instruction.');
    const lighting = mode==='edit' ? 'Keep the base portrait’s unretouched skin detail and existing light unless a change is requested.' :
      fs.readFileSync(reference('studio-prompt.txt'),'utf8').trim();
    request.prompt = [subjectRole,subject,direction,framing,lightingRole,lighting].join('\n\n');
  }
  if (ids) {
    check(ids.length===lightingIndex && ids.every(id=>id.trim().length>0),
      'Supply exactly one --id per transmitted image in order, including the final lighting image.');
    check(!ids.slice(0,-1).includes(ids.at(-1)), 'Lighting image ID must occur only once, last.');
    request.image_ids=ids;
  }
  return {mode, paths, lightingPath:light, lightingIndex, subjectRole, emotion, direction, lightingRole, framing,
    output, request, complete:Boolean(request.prompt && request.image_ids)};
}
try {
  console.log(JSON.stringify(prepare(process.argv.slice(2)), null, 2));
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
