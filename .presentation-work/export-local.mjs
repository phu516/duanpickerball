import fs from 'node:fs/promises';
import { Presentation, PresentationFile } from 'file:///C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1207-868-0_26.1207.868.0_x64__3k8sg7r9htsxt/dependencies/node/node_modules/@oai/artifact-tool/dist/artifact_tool.mjs';
import { build } from './build-slides.mjs';
import { finalizePresentation } from 'file:///C:/Users/nguye/.codex/plugins/cache/openai-primary-runtime/presentations/26.1207.11428/skills/presentations/container_tools/artifact_tool_utils.mjs';
const root='C:/Users/nguye/Desktop/duanpickerball/.presentation-work';
const runtime='C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1207-868-0_26.1207.868.0_x64__3k8sg7r9htsxt/dependencies';
const skill='C:/Users/nguye/.codex/plugins/cache/openai-primary-runtime/presentations/26.1207.11428/skills/presentations';
const p=Presentation.create({slideSize:{width:1280,height:720}});
await build({presentation:p,input:{start:0,end:18}});
p.slides.getItem(4).images.items[0].frame={left:64,top:253,width:1152,height:53};
p.slides.getItem(9).images.items[0].frame={left:64,top:280,width:740,height:287};
p.slides.getItem(10).images.items[0].crop={left:0.267,top:0.07,right:0.52,bottom:0.57};
p.slides.getItem(10).images.items[0].frame={left:64,top:260,width:390,height:304};
await (await PresentationFile.exportPptx(p)).save(root+'/candidate.pptx');
await fs.mkdir(root+'/final',{recursive:true});
const result=await finalizePresentation({
  workspaceDir:root,candidatePath:root+'/candidate.pptx',finalPath:root+'/final/PickleZone_Hoan_Chinh.pptx',
  pythonExecutable:runtime+'/python/python.exe',
  integrityValidatorPath:skill+'/container_tools/inspect_presentation_package_integrity.py',
  layoutValidatorPath:skill+'/container_tools/inspect_presentation_layout_geometry.py',
  layoutArgs:['--expected-slide-size-emu','12192000,6858000'],
  explicitTotalSlideCount:18,requiredNativeTableOwnerSlides:[],requiredNativeChartOwnerSlides:[],
  fontPolicy:{basis:'design',families:['Arial']},verifyArtifactToolImport:true,
  receiptPath:root+'/validation-images.json'
});
console.log(JSON.stringify(result));



