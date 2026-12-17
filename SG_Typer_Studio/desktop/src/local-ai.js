// Generative Fill on this computer with FLUX (FLUX.2 Klein 4B, FLUX 3 Klein): what a browser can't
// run. stable-diffusion.cpp's server draws the selection again, its weights in RAM or on the
// graphics card, and nothing leaves the computer.
//
// Nothing is here until someone picks one of these models: the engine (30 to 40 MB) and the
// model's files (about 6 GB) are downloaded then, from fixed addresses, and checked against their
// SHA-256. The page only names a model: it can't choose what is downloaded nor what is run, so an
// embedded renderer can do no more here than in Chromium. Removing a model frees its files.

const crypto = require("crypto");
const zlib = require("zlib");
const fs = require("fs");
const net = require("net");
const os = require("os");
const path = require("path");
const { spawn, execFile, execFileSync } = require("child_process");
const { Readable } = require("stream");
const { app } = require("electron");

const RELEASE = "https://github.com/leejet/stable-diffusion.cpp/releases/download/master-1254-25168e5/";
const ENGINES = {
  // Vulkan: NVIDIA, AMD and Intel graphics cards alike, the processor otherwise
  win32: { url: `${RELEASE}sd-master-25168e5-bin-win-vulkan-x64.zip`, sha256: "e0f46b175265d4bff5ae3696c7d333db9b9d438ef7ae50f41f0e3b3f65393e0f", size: 32695812, server: "sd-server.exe" },
};
const HF = "https://huggingface.co/";
const FILES = {
  vae: { name: "flux2-vae.safetensors", url: `${HF}unsloth/FLUX.2-VAE/resolve/bda21a63a9d498e7e718221c75f0a7fed443369f/split_files/vae/flux2-vae.safetensors`, sha256: "d64f3a68e1cc4f9f4e29b6e0da38a0204fe9a49f2d4053f0ec1fa1ca02f9c4b5", size: 336213556 },
  klein2: { name: "flux-2-klein-4b-Q5_K_M.gguf", url: `${HF}unsloth/FLUX.2-klein-4B-GGUF/resolve/a09d5bb51ac4000ccd9643d10e9db3ed14200508/flux-2-klein-4b-Q5_K_M.gguf`, sha256: "58c01c75fee2272eadb127f53e26dd05a5a8e7f812e37c36fa44603301f91e54", size: 3073368640 },
  qwen3: { name: "Qwen3-4B-Q4_K_M.gguf", url: `${HF}unsloth/Qwen3-4B-GGUF/resolve/22c9fc8a8c7700b76a1789366280a6a5a1ad1120/Qwen3-4B-Q4_K_M.gguf`, sha256: "f6f851777709861056efcdad3af01da38b31223a3ba26e61a4f8bf3a2195813a", size: 2497281312 },
  klein3: { name: "flux3-image-klein-Q4_K.gguf", url: `${HF}leejet/flux-3-image-klein-GGUF/resolve/1c2ad2f9b9247ccca6506a23bdb033fdb0873321/flux3-image-klein-Q4_K.gguf`, sha256: "19ddbfbed61da4bb16ebf169aaf48e9e5db43aba557be1ee537e9f00f586092e", size: 3514023104 },
  qwen3vl: { name: "Qwen3VL-4B-Instruct-Q4_K_M.gguf", url: `${HF}Qwen/Qwen3-VL-4B-Instruct-GGUF/resolve/1cd86afb9a95c410a6038ab3b40d8b578c892266/Qwen3VL-4B-Instruct-Q4_K_M.gguf`, sha256: "66358cb18bb6b3b1b6675aa412c7a88ef01d228f481184d13668e5201c730a0a", size: 2497281664 },
  // Ideogram is made for this bigger encoder rather than the 4B one the other models share
  qwen3vl8b: { name: "Qwen3-VL-8B-Instruct-Q4_K_M.gguf", url: `${HF}unsloth/Qwen3-VL-8B-Instruct-GGUF/resolve/b93a7ee713758252c555be4210c00540df954dc2/Qwen3-VL-8B-Instruct-Q4_K_M.gguf`, sha256: "108e7ff92b78eefd3db4741885104acba514255c11b617d3c7b197a5f46efe89", size: 5027785568 },
  // Ideogram 4.6 draws from this one file, made for it
  ideogram46: { name: "ideogram_4.6-Q8_0.gguf", url: `${HF}leejet/Ideogram-4.6-dev-GGUF/resolve/b04f25e3dbe125cfbcd83d4eeea372eef9ebd70b/ideogram_4.6-Q8_0.gguf`, sha256: "84dd83b70bbec8537c59dfc98017f4137f75344d1d36ee6898023182319e6c24", size: 10140666976 },
  // Z-Image-Turbo draws from this one file
  zimage: { name: "z_image_turbo-Q4_K.gguf", url: `${HF}leejet/Z-Image-Turbo-GGUF/resolve/c61c0e422dc8b541b7548cf33a4ef8302b0f8085/z_image_turbo-Q4_K.gguf`, sha256: "14b375ab4f226bc5378f68f37e899ef3c2242b8541e61e2bc1aff40976086fbd", size: 3864250304 },
  // Z-Image is made for Qwen3-4B-Instruct-2507, not the plain Qwen3-4B the FLUX models share
  qwen3instruct: { name: "Qwen3-4B-Instruct-2507-Q4_K_M.gguf", url: `${HF}unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/a06e946bb6b655725eafa393f4a9745d460374c9/Qwen3-4B-Instruct-2507-Q4_K_M.gguf`, sha256: "3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597", size: 2497281120 },
  // The FLUX VAE, the one Z-Image was made for
  flux1vae: { name: "ae.safetensors", url: `${HF}Comfy-Org/Z-Image-Turbo/resolve/6fc90a3b1b653e935a0d175e260736de25b84df5/split_files/vae/ae.safetensors`, sha256: "afc8e28272cd15db3919bacdb6918ce9c1ed22e96cb12c4d5ed0fba823529e38", size: 335304388 },
  qwenimage: { name: "Qwen_Image-Q4_K_M.gguf", url: `${HF}QuantStack/Qwen-Image-GGUF/resolve/257f261fa92593bed760aa6fa3f7921a49fea00f/Qwen_Image-Q4_K_M.gguf`, sha256: "645473886d7dbb0103f84c563c798f7b0867293d919752d4d6be6a432b0bc988", size: 13065746976 },
  // Qwen Image draws with Qwen2.5-VL and its own VAE
  qwen25vl: { name: "Qwen2.5-VL-7B-Instruct.Q4_K_M.gguf", url: `${HF}mradermacher/Qwen2.5-VL-7B-Instruct-GGUF/resolve/cfa2baa09946b211c107e6e104948987a64dd2c1/Qwen2.5-VL-7B-Instruct.Q4_K_M.gguf`, sha256: "0f00a930ba3108b6861ddadf74d8ebbd82e257c63eba728e62c3e8970f5eed94", size: 4683072512 },
  qwenimagevae: { name: "qwen_image_vae.safetensors", url: `${HF}Comfy-Org/Qwen-Image/resolve/1f12b17be14c89b026c51a91d67c32f84bb047bc/split_files/vae/qwen_image_vae.safetensors`, sha256: "a70580f0213e67967ee9c95f05bb400e8fb08307e017a924bf3441223e023d1f", size: 253806246 },
  animapreview: { name: "anima-preview-Q4_K_M.gguf", url: `${HF}Bedovyy/Anima-GGUF/resolve/51ddc6044dc6f2bd96979f00465284470ce5b6bc/anima-preview-Q4_K_M.gguf`, sha256: "219ff28288177b526ec3197309045ab0c11ede88ed7d6f6a27d0148033a8de00", size: 1421648000 },
  animaencoder: { name: "Qwen3-0.6B-Base.Q8_0.gguf", url: `${HF}mradermacher/Qwen3-0.6B-Base-GGUF/resolve/b8b11a6dbbb14c739e25018f3f77abac860c28f4/Qwen3-0.6B-Base.Q8_0.gguf`, sha256: "4b088f1793f6cba9f0c2f77ab835ef6734f205c2159168698c6e1a51b7df168a", size: 639447232 },
  zimagebase: { name: "z-image-Q4_K_M.gguf", url: `${HF}unsloth/Z-Image-GGUF/resolve/a84a5f4e7dcff6bc446c0a54a477a4a21aa800b0/z-image-Q4_K_M.gguf`, sha256: "e7fe0cd70917d8f266df936672210b5397bca8092a22608cf2c1fdc266f78a8c", size: 3850115136 },
  klein2base: { name: "flux-2-klein-base-4b-Q4_0.gguf", url: `${HF}leejet/FLUX.2-klein-base-4B-GGUF/resolve/d12671125306ca6b5f6db1b33ed4c80c8511a53f/flux-2-klein-base-4b-Q4_0.gguf`, sha256: "c3a2854510677b7aa37dd7547d908c54889a76c6d6aa3ffe902fcaa092d1328b", size: 2460378560 },
  klein3base: { name: "flux3-image-klein-base-Q4_K.gguf", url: `${HF}leejet/flux-3-image-klein-base-GGUF/resolve/d4b505c40929b77695c1b629e6ae3689239d65b9/flux3-image-klein-base-Q4_K.gguf`, sha256: "924ec5cf4b02ce612cbcf6722a031ef0ef63a765b21b5012e7df8c675b1bd404", size: 3493575712 },
  animaturbo: { name: "anima-turbo-v1.0-Q4_K_M.gguf", url: `${HF}Abiray/Anima-turbo-v1.0-GGUF/resolve/f54210b8c663552518b2caf01b8132a765e86628/anima-turbo-v1.0-Q4_K_M.gguf`, sha256: "5a0c61e7547558a58f26f8be50bd0236becf2019359c0cdd76a0694ad5213835", size: 1384407168 },
  qwenedit: { name: "Qwen_Image_Edit-Q4_K_M.gguf", url: `${HF}QuantStack/Qwen-Image-Edit-GGUF/resolve/acab6f9f09973bc8a128a1e04e809acb65784e1c/Qwen_Image_Edit-Q4_K_M.gguf`, sha256: "52fde8590c26b361158bf40c573cc18805c65279cdd86fb38710863771c8eaf0", size: 13065746976 },
  qwenedit2509: { name: "Qwen-Image-Edit-2509-Q4_K_S.gguf", url: `${HF}QuantStack/Qwen-Image-Edit-2509-GGUF/resolve/84a3006979126011422eeeefe0c9485ddf431ef5/Qwen-Image-Edit-2509-Q4_K_S.gguf`, sha256: "07e64364812e527e0e39db3770440f76a5ed4732926c54a0a0e7da841cbe0ce6", size: 12204309024 },
  qwenedit2511: { name: "qwen-image-edit-2511-Q4_K_M.gguf", url: `${HF}unsloth/Qwen-Image-Edit-2511-GGUF/resolve/52838251db242ddd8e8d0118de36c71006d7c397/qwen-image-edit-2511-Q4_K_M.gguf`, sha256: "07951f61941a81e236cbd4a9b6f250d49626b3ba518f260135bf2e01a87cf1c8", size: 12842830432 },
  qwen25vision: { name: "Qwen2.5-VL-7B-Instruct.mmproj-Q8_0.gguf", url: `${HF}mradermacher/Qwen2.5-VL-7B-Instruct-GGUF/resolve/cfa2baa09946b211c107e6e104948987a64dd2c1/Qwen2.5-VL-7B-Instruct.mmproj-Q8_0.gguf`, sha256: "2185ca0adf339f96845318c7b666f5d242f86bbace5657a89cb834785d0cea57", size: 853119712 },
  klein29b: { name: "flux-2-klein-9b-Q4_0.gguf", url: `${HF}leejet/FLUX.2-klein-9B-GGUF/resolve/cc588497a95ffc2937ebbd6b9b3916a11ada6e5b/flux-2-klein-9b-Q4_0.gguf`, sha256: "a7e77afa96871d16679ff7b949bd25f20c8179f219c4b662cac91e81ed99b944", size: 5616208032 },
  qwen38b: { name: "Qwen3-8B-Q4_K_M.gguf", url: `${HF}unsloth/Qwen3-8B-GGUF/resolve/a6adef130ffb23ddaf1a62fec9dced968c9bc482/Qwen3-8B-Q4_K_M.gguf`, sha256: "120307ba529eb2439d6c430d94104dabd578497bc7bfe7e322b5d9933b449bd4", size: 5027784512 },
  fiboedit: { name: "fibo2_edit_turbo_int8_convrot.safetensors", url: `${HF}Comfy-Org/Fibo-2.0/resolve/4742d4bec410034142c8e65559e5f00c6f29eccb/diffusion_models/fibo2_edit_turbo_int8_convrot.safetensors`, sha256: "1f6fa7c499191f405467123f655f11762661eaa5bd479d1da8f161398ef72c3b", size: 8408562474 },
  qwen3vlvision: { name: "mmproj-Qwen3VL-4B-Instruct-F16.gguf", url: `${HF}Qwen/Qwen3-VL-4B-Instruct-GGUF/resolve/1cd86afb9a95c410a6038ab3b40d8b578c892266/mmproj-Qwen3VL-4B-Instruct-F16.gguf`, sha256: "256f3a43bd4205ffef48d6b92715e1e70b5b0e9aef06522584967513a9985331", size: 836180256 },
  ph3diffusion: { name: "p-h3-image_int8_convrot.safetensors", url: `${HF}PrunaAI/P-Image-OSS-Comfy/resolve/177745a635feb2f0adf3db3693297cb63fea3dda/diffusion_models/p-h3-image_int8_convrot.safetensors`, sha256: "b156fd4fe9d169e58cb2b07f9594ec740ff8f0e052d62b009e6dd034de5865e7", size: 21213068840 },
  ph3encoder: { name: "p-h3-image_text_encoder_int8_convrot.safetensors", url: `${HF}PrunaAI/P-Image-OSS-Comfy/resolve/177745a635feb2f0adf3db3693297cb63fea3dda/text_encoders/p-h3-image_text_encoder_int8_convrot.safetensors`, sha256: "fb42c9ff0597e61729475d0b48b69b591ffe06d0b442a79dde22b14fadbe1c0f", size: 5120870504 },
  ph3vae: { name: "p-h3-image_vae_bf16.safetensors", url: `${HF}PrunaAI/P-Image-OSS-Comfy/resolve/177745a635feb2f0adf3db3693297cb63fea3dda/vae/p-h3-image_vae_bf16.safetensors`, sha256: "a1f2a7a98d0f2d1e761656fc5701dd43d7cf46d1bbdaa5d866a3e961e97487d7", size: 5559036680 },
};
// Each model: its diffusion model, its text encoder, the VAE it decodes with, and its steps
// (FLUX 3 Klein is made for 16; 8 erase as well, in half the time). A model may also say the
// guidance it was made for, when 1 is not it.
const MODELS = {
  "flux2-klein-4b": { diffusion: "klein2", llm: "qwen3", vae: "vae", steps: 4 },
  "flux3-klein": { diffusion: "klein3", llm: "qwen3vl", vae: "vae", steps: 8 },
  "ideogram-4.6": { diffusion: "ideogram46", llm: "qwen3vl8b", vae: "vae", steps: 12 },
  "z-image-turbo": { diffusion: "zimage", llm: "qwen3instruct", vae: "flux1vae", steps: 8 },
  "qwen-image": { diffusion: "qwenimage", llm: "qwen25vl", vae: "qwenimagevae", steps: 20, cfg: 2.5 },
  "anima-preview": { diffusion: "animapreview", llm: "animaencoder", vae: "qwenimagevae", steps: 20, cfg: 6 },
  "z-image-base": { diffusion: "zimagebase", llm: "qwen3instruct", vae: "flux1vae", steps: 20, cfg: 5 },
  "flux2-klein-base-4b": { diffusion: "klein2base", llm: "qwen3", vae: "vae", steps: 20, cfg: 4, scheduler: "flux2" },
  "flux3-klein-base": { diffusion: "klein3base", llm: "qwen3vl", vae: "vae", steps: 20, cfg: 3.5 },
  "anima-turbo-1.0": { diffusion: "animaturbo", llm: "animaencoder", vae: "qwenimagevae", steps: 8, cfg: 1 },
  "qwen-image-edit": { diffusion: "qwenedit", llm: "qwen25vl", vision: "qwen25vision", vae: "qwenimagevae", steps: 20, cfg: 2.5, flowShift: 3, referenceEdit: true },
  "qwen-image-edit-2509": { diffusion: "qwenedit2509", llm: "qwen25vl", vision: "qwen25vision", vae: "qwenimagevae", steps: 20, cfg: 2.5, flowShift: 3, referenceEdit: true },
  "qwen-image-edit-2511": { diffusion: "qwenedit2511", llm: "qwen25vl", vision: "qwen25vision", vae: "qwenimagevae", steps: 20, cfg: 2.5, flowShift: 3, modelArgs: "qwen_image_zero_cond_t=true", referenceEdit: true },
  "flux2-klein-9b": { diffusion: "klein29b", llm: "qwen38b", vae: "vae", steps: 4, cfg: 1, scheduler: "flux2", referenceEdit: true },
  "fibo2-edit-turbo": { diffusion: "fiboedit", llm: "qwen3vl", vision: "qwen3vlvision", vae: "vae", steps: 4, cfg: 1, referenceEdit: true },
  "p-h3-image": { diffusion: "ph3diffusion", llm: "ph3encoder", vae: "ph3vae", steps: 8, cfg: 1, referenceEdit: true, alignment: 32, rng: "cpu", sigmas: [1, 0.984753, 0.967905, 0.951688, 0.925372, 0.881923, 0.810083, 0.528718, 0] },
};
// Models the catalog found on HuggingFace: the family's encoder, VAE and steps with this
// repository's own file, adopted into FILES and MODELS like any other. live.json sits beside
// the models, so a folder carried to another computer keeps them, and it is written only once
// a download has finished — a failed install leaves nothing behind.
// Only conservative family-specific repository and diffusion filenames are accepted. A name
// match is a conservative filter, not a guarantee about third-party weights or their license.
const LIVE_FAMILIES = {
  "flux2-klein-4b": { searches: ["FLUX.2-klein-4B", "FLUX-2-klein-4B"], repo: /^(?:[a-z0-9]+[-_])?flux[.-]2[-_]klein[-_]4b(?:[-_](?:ggufs?|sdcpp))*$/i, file: /^flux[-_.]2[-_]klein[-_]4b[-_](?:q[234568]|f16|bf16).*\.gguf$/i },
  "flux2-klein-base-4b": { searches: ["FLUX.2-klein-base-4B", "FLUX-2-klein-base-4B"], repo: /^(?:[a-z0-9]+[-_])?flux[.-]2[-_]klein[-_]base[-_]4b(?:[-_](?:ggufs?|sdcpp))*$/i, file: /^flux[-_.]2[-_]klein[-_]base[-_]4b[-_](?:q[234568]|f16|bf16).*\.gguf$/i },
  "flux3-klein-base": { searches: ["flux-3-image-klein-base", "flux3-image-klein-base"], repo: /^(?:[a-z0-9]+[-_])?flux[-_.]?3[-_]image[-_]klein[-_]base(?:[-_](?:ggufs?|sdcpp))*$/i, file: /^flux[-_.]?3[-_]image[-_]klein[-_]base[-_](?:q[234568]|f16|bf16).*\.gguf$/i },
  "anima-turbo-1.0": { searches: ["Anima-turbo-v1.0-GGUF"], repo: /^anima[-_]turbo[-_]v1[.]0[-_]ggufs?$/i, file: /^anima[-_]turbo[-_]v1[.]0[-_](?:q[234568]|f16|bf16).*\.gguf$/i },
  "flux3-klein": { searches: ["flux-3-image-klein", "flux3-image-klein"], repo: /^(?:[a-z0-9]+[-_])?flux[-_.]?3[-_]image[-_]klein(?:[-_](?:ggufs?|sdcpp))*$/i, file: /^flux[-_.]?3[-_]image[-_]klein[-_](?:q[234568]|f16|bf16).*\.gguf$/i },
  "ideogram-4.6": { searches: ["Ideogram-4.6", "Ideogram_4.6"], repo: /^(?:[a-z0-9]+[-_])?ideogram[-_.]4[.]6(?:[-_](?:dev|ggufs?|sdcpp))*$/i, file: /^ideogram[-_.]4[.]6(?:[-_]dev)?[-_](?:q[234568]|f16|bf16).*\.gguf$/i },
  "z-image-turbo": { searches: ["Z-Image-Turbo", "z_image_turbo"], repo: /^(?:[a-z0-9]+[-_])?z[-_]image[-_]turbo(?:[-_](?:ggufs?|sdcpp))*$/i, file: /^z[-_]image[-_]turbo[-_](?:q[234568]|f16|bf16).*\.gguf$/i },
  "z-image-base": { searches: ["Z-Image-GGUF", "Z-Image-Base-GGUF"], repo: /^z[-_]image(?:[-_]base)?(?:[-_]ggufs?)$/i, file: /^z[-_]image(?:[-_]base)?[-_](?:q[234568]|f16|bf16).*\.gguf$/i },
  "qwen-image": { searches: ["Qwen-Image-GGUF", "Qwen_Image-GGUF"], repo: /^(?:[a-z0-9]+[-_])?qwen[-_]image(?:[-_](?:ggufs?|sdcpp))*$/i, file: /^qwen[-_]image[-_](?:q[234568]|f16|bf16).*\.gguf$/i },
  "anima-preview": { searches: ["Anima-GGUF", "Anima-preview-GGUF"], repo: /^anima(?:[-_]preview)?[-_]ggufs?$/i, file: /^anima[-_]preview[-_](?:q[234568]|f16|bf16).*\.gguf$/i },
  "qwen-image-edit": { searches: ["Qwen-Image-Edit-GGUF"], repo: /^qwen[-_]image[-_]edit[-_]ggufs?$/i, file: /^qwen[-_]image[-_]edit[-_](?:q[234568]|f16|bf16).*\.gguf$/i },
  "qwen-image-edit-2509": { searches: ["Qwen-Image-Edit-2509-GGUF"], repo: /^qwen[-_]image[-_]edit[-_]2509[-_]ggufs?$/i, file: /^qwen[-_]image[-_]edit[-_]2509[-_](?:q[234568]|f16|bf16).*\.gguf$/i },
  "qwen-image-edit-2511": { searches: ["Qwen-Image-Edit-2511-GGUF"], repo: /^qwen[-_]image[-_]edit[-_]2511[-_]ggufs?$/i, file: /^qwen[-_]image[-_]edit[-_]2511[-_](?:q[234568]|f16|bf16).*\.gguf$/i },
  "flux2-klein-9b": { searches: ["FLUX.2-klein-9B", "FLUX-2-klein-9B"], repo: /^(?:[a-z0-9]+[-_])?flux[.-]2[-_]klein[-_]9b(?:[-_](?:ggufs?|sdcpp))*$/i, file: /^flux[-_.]2[-_]klein[-_]9b[-_](?:q[234568]|f16|bf16).*\.gguf$/i },
};
const liveEntries = new Map();
let catalogEntries = new Map();
const livePath = () => path.join(root(), "models", "live.json");
const forgetLive = (id) => { delete FILES[id]; delete MODELS[id]; liveEntries.delete(id); };
const adoptLive = (d) => {
  const family = d && Object.hasOwn(LIVE_FAMILIES, d.family) && LIVE_FAMILIES[d.family];
  const repo = d && typeof d.repo === "string" && d.repo.split("/");
  const valid = family && repo && repo.length === 2 && /^[\w.-]+$/.test(repo[0]) && family.repo.test(repo[1]) &&
    typeof d.file === "string" && d.file === path.basename(d.file) && family.file.test(d.file) && /(?:Q[234568]_[0-9K](?:_[MSL])?|F16|BF16)\.gguf$/i.test(d.file) &&
    /^[a-f0-9]{40}$/i.test(d.revision) && /^[a-f0-9]{64}$/i.test(d.sha256) && Number.isSafeInteger(d.size) && d.size > 0 &&
    d.id === `hf:${d.repo}:${d.file}`;
  if (!valid) throw new LocalError("other", "Invalid catalog model.");
  const name = `hf-${crypto.createHash("sha256").update(d.id).digest("hex").slice(0, 24)}.gguf`;
  FILES[d.id] = { name, url: `${HF}${d.repo}/resolve/${d.revision}/${encodeURIComponent(d.file)}`, sha256: d.sha256, size: d.size };
  MODELS[d.id] = { ...MODELS[d.family], diffusion: d.id };
  liveEntries.set(d.id, d);
};
const persistLive = async () => {
  await fs.promises.mkdir(path.dirname(livePath()), { recursive: true });
  const temp = `${livePath()}.tmp`;
  await fs.promises.writeFile(temp, JSON.stringify([...liveEntries.values()], null, 2));
  await fs.promises.rename(temp, livePath());
};
let hydrated = false;
const hydrateLive = () => {
  if (hydrated) return;
  hydrated = true;
  [...liveEntries.keys()].forEach(forgetLive);
  try {
    const list = JSON.parse(fs.readFileSync(livePath(), "utf8"));
    if (Array.isArray(list)) list.forEach((d) => { try { adoptLive(d); } catch (_) {} });
  } catch (_) { /* No catalog models in this folder yet. */ }
};
const catalog = async () => {
  const found = new Map();
  const get = async (url) => {
    const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`HuggingFace HTTP ${response.status}`);
    return response.json();
  };
  const results = await Promise.allSettled(Object.entries(LIVE_FAMILIES).map(async ([family, rule]) => {
    const searches = await Promise.allSettled(rule.searches.map((search) => get(`${HF}api/models?search=${encodeURIComponent(search)}&sort=downloads&direction=-1&limit=50`)));
    const lists = searches.filter((r) => r.status === "fulfilled" && Array.isArray(r.value)).map((r) => r.value);
    if (!lists.length) throw new Error("HuggingFace search unavailable");
    const repos = lists.flat().filter((r, i, all) => all.findIndex((other) => other.id === r.id) === i);
    await Promise.all(repos.filter((r) => typeof r.id === "string" && r.id.split("/").length === 2 && /^[\w.-]+$/.test(r.id.split("/")[0]) && rule.repo.test(r.id.split("/")[1])).slice(0, 20).map(async (r) => {
      try {
        const info = await get(`${HF}api/models/${r.id}?expand=sha&expand=gated`);
        if (info.gated !== false || !/^[a-f0-9]{40}$/i.test(info.sha)) return;
        const tree = await get(`${HF}api/models/${r.id}/tree/${info.sha}?recursive=true&limit=1000`);
        if (!Array.isArray(tree)) return;
        for (const item of tree) {
          if (typeof item.path !== "string" || item.path !== path.basename(item.path) || !rule.file.test(item.path) || !/(?:Q[234568]_[0-9K](?:_[MSL])?|F16|BF16)\.gguf$/i.test(item.path) || !item.lfs || !/^[a-f0-9]{64}$/i.test(item.lfs.oid) || !Number.isSafeInteger(item.size) || item.size <= 0) continue;
          const pin = FILES[MODELS[family].diffusion];
          if (pin.sha256 === item.lfs.oid) continue;
          const d = { id: `hf:${r.id}:${item.path}`, family, repo: r.id, file: item.path, revision: info.sha, sha256: item.lfs.oid, size: item.size, name: `${r.id} · ${item.path}` };
          found.set(d.id, d);
        }
      } catch (_) { /* An unavailable repository does not hide other results. */ }
    }));
  }));
  if (results.every((r) => r.status === "rejected")) throw new LocalError("other", "HuggingFace catalog is unavailable.");
  catalogEntries = found;
  return [...found.values()];
};
// The server keeps its model in memory (about 5 GB) this long after the last fill
const IDLE = 5 * 60 * 1000;
const START_LIMIT = 3 * 60 * 1000;
// The model and the engine take 5 to 6 GB of memory: with less than this, the computer would
// only crawl, or stop (measured on an M4 with 24 GB: three servers left behind froze it)
const MEMORY = 15 * 1024 ** 3;
const enoughMemory = os.totalmem() >= MEMORY;

const engine = ENGINES[process.platform] || null;
// A saved settings file, if any; the settings dialog returns its path in a different module
const settingsFile = () => path.join(app.getPath("userData"), "local-ai.json");
// The profiles this app had before its renames: a model downloaded there is still a model
const LEGACY_PROFILES = ["SG_Typer_Studio", "TypeR Studio"];
const profileFolder = (name) => path.join(app.getPath("appData"), name, "local-ai");
const defaultFolder = () => path.join(app.getPath("userData"), "local-ai");
const readable = (target) => {
  try {
    return fs.statSync(target).isFile();
  } catch (error) {
    return false;
  }
};
// Folders this app itself knows models in: its own, the ones of its earlier profiles, and the
// environment variable's. A folder picked in the settings is added to that list where it's used.
const knownFolders = () => {
  const places = [defaultFolder(), ...LEGACY_PROFILES.map(profileFolder)];
  if (process.env.TYPER_LOCAL_AI_DIR) places.push(process.env.TYPER_LOCAL_AI_DIR);
  return places.filter((one, at) => one && places.indexOf(one) === at);
};
// Files of the models the app knows, seen in a folder: whatever version put them there
const holdsModels = (folder) => Object.keys(FILES).some((key) => readable(path.join(folder, "models", FILES[key].name)));
const missingFolder = (folder) => {
  try {
    return !fs.statSync(folder).isDirectory();
  } catch (error) {
    return true;
  }
};
let chosen = null;
// What the settings hold, as read: { folder }, where an empty folder is the app's own place on
// purpose. Null when there is no settings file at all. An older version made a directory of that
// name instead (mkdir before writeFile), so every write failed with EISDIR and the choice was
// gone at the next start: such a directory is not settings, and it is replaced when they're next
// written.
const readSettings = () => {
  try {
    const saved = JSON.parse(fs.readFileSync(settingsFile(), "utf8"));
    if (!saved || typeof saved.folder !== "string") return null;
    return { folder: saved.folder.trim() };
  } catch (error) {
    return null;
  }
};
// The folder picked in the settings, or "" for the app's own place; null when nothing was chosen
const savedChoice = () => {
  const settings = readSettings();
  return settings ? settings.folder : null;
};
// Whether a folder was chosen here, the app's own included: that is what the settings file says
const hasChoice = () => readSettings() !== null;
// Models in a folder this app looked at before: after a rename or a lost choice, the models are
// here and the app goes on using them instead of downloading six gigabytes again
const adopted = () => {
  const found = knownFolders().filter((one) => !missingFolder(one) && holdsModels(one));
  return found.length ? found[0] : "";
};
const savedFolder = () => {
  if (chosen !== null) return chosen;
  // What the settings say is read once, then kept in memory. Nothing is written here: a write
  // while the folder is being changed could land after the change and undo it
  const settings = readSettings();
  if (settings) {
    // An empty folder is the app's own place on purpose, and is taken as it is. A folder whose
    // drive is away gives way to one that still has the models, while the choice itself stays
    // for when the drive comes back
    chosen = !settings.folder ? "" : !missingFolder(settings.folder) ? settings.folder : adopted() || settings.folder;
    return chosen;
  }
  // Nothing chosen yet: the models of an earlier profile or of another folder are used as found
  chosen = adopted();
  return chosen;
};
// The settings are written whole, then renamed: a start halfway through a write reads the
// version before it instead of half a file
const writeChoice = async (folder) => {
  await fs.promises.mkdir(path.dirname(settingsFile()), { recursive: true });
  // A directory made by an older version stands where the file belongs, and it holds nothing
  try {
    if ((await fs.promises.stat(settingsFile())).isDirectory()) await fs.promises.rm(settingsFile(), { recursive: true, force: true });
  } catch (error) { /* no settings there yet: nothing to replace */ }
  // Written under a name of its own, so a start reading the settings meanwhile sees the version
  // before this one, not half a file
  const temporary = `${settingsFile()}.${process.pid}-${Math.random().toString(36).slice(2)}.tmp`;
  await fs.promises.writeFile(temporary, `${JSON.stringify({ folder }, null, 2)}\n`, "utf8");
  await fs.promises.rename(temporary, settingsFile());
};
// Where the engine and the models are: the folder picked in the settings, else the environment
// variable, else the app's own folder. Everything below reads it, so picking another folder
// moves what is downloaded from then on; a model already somewhere else is downloaded again.
const root = () => {
  // Every path runs through here, so the folder's live.json is read on the first one, and
  // re-read after a new choice (setFolder clears the mark)
  hydrateLive();
  return savedFolder() || process.env.TYPER_LOCAL_AI_DIR || path.join(app.getPath("userData"), "local-ai");
};
const engineDir = () => path.join(root(), "engine");
const filePath = (key) => path.join(root(), "models", FILES[key].name);
// A file is kept once checked: its mark says so, so it isn't hashed again at every start
const markPath = (target) => `${target}.ok`;
const isChecked = (target, size) => {
  try {
    return fs.statSync(target).size === size && fs.existsSync(markPath(target));
  } catch (error) {
    return false;
  }
};
const filesOf = (model) => {
  const one = MODELS[model];
  return one ? [one.diffusion, one.llm, one.vae, one.vision].filter(Boolean) : [];
};
const engineReady = () => Boolean(engine) && isChecked(path.join(engineDir(), "engine.zip"), engine.size) && fs.existsSync(path.join(engineDir(), engine.server));
const installed = (model) => {
  root();
  const one = MODELS[model];
  if (!one) return false;
  return engineReady() && filesOf(model).every((key) => isChecked(filePath(key), FILES[key].size));
};
// What is still to download for a model, in bytes
const missing = (model) => {
  let bytes = engine && !engineReady() ? engine.size : 0;
  filesOf(model).forEach((key) => { if (!isChecked(filePath(key), FILES[key].size)) bytes += FILES[key].size; });
  return bytes;
};
// The app's own files: the name is what a model needs, not the model
const ownFiles = () => new Set(Object.keys(FILES).map((key) => FILES[key].name));
const status = () => ({
  available: Boolean(engine) && enoughMemory,
  memory: enoughMemory,
  // Where the models and the engine are kept, so the settings can say it and open it, and
  // whether that place was picked here, found in an older profile, or is the app's own
  folder: root(),
  folderSet: hasChoice(),
  folderFound: !hasChoice() && Boolean(savedFolder()) && path.resolve(savedFolder()) !== path.resolve(defaultFolder()),
  defaultFolder: defaultFolder(),
  models: Object.fromEntries(Object.keys(MODELS).map((model) => [model, { installed: installed(model), download: missing(model), weights: FILES[MODELS[model].diffusion].size, size: filesOf(model).reduce((sum, key) => sum + FILES[key].size, 0) + (engine ? engine.size : 0) }])),
  // The models the catalog brought from HuggingFace, by the names the settings should show
  live: [...liveEntries.values()].map(({ id, name, size, repo, file }) => ({ id, name, size, repo, file })),
});

class LocalError extends Error {
  constructor(kind, message) {
    super(message || kind);
    this.kind = kind;
  }
}

/* ------------------------------------ downloading ----------------------------------- */

const hashFile = (target, hash) => new Promise((resolve, reject) => {
  const stream = fs.createReadStream(target);
  stream.on("data", (chunk) => hash.update(chunk));
  stream.on("end", resolve);
  stream.on("error", reject);
});

// Downloads one file, going on from where a stopped download left it, and checks it
const download = async ({ url, sha256, size }, target, signal, onBytes) => {
  if (isChecked(target, size)) {
    onBytes(size);
    return;
  }
  await fs.promises.mkdir(path.dirname(target), { recursive: true });
  const part = `${target}.part`;
  const hash = crypto.createHash("sha256");
  // A file already whole (put there by hand, or a mark lost) only needs checking
  let start = 0;
  for (const candidate of [target, part]) {
    try {
      const { size: had } = await fs.promises.stat(candidate);
      if (had > 0 && had <= size) {
        if (candidate === target) await fs.promises.rename(target, part);
        start = had;
        break;
      }
    } catch (error) {}
  }
  if (start) await hashFile(part, hash);
  onBytes(start);
  if (start < size) {
    let response;
    try {
      response = await fetch(url, { signal, headers: start ? { Range: `bytes=${start}-` } : {} });
    } catch (error) {
      if (signal && signal.aborted) throw new LocalError("cancelled");
      throw new LocalError("download", String((error && error.message) || error));
    }
    // A server that ignores the range sends it all again
    if (start && response.status === 200) {
      await fs.promises.rm(part, { force: true });
      return download({ url, sha256, size }, target, signal, onBytes);
    }
    if (!response.ok || !response.body) throw new LocalError("download", `HTTP ${response.status}`);
    const out = fs.createWriteStream(part, { flags: start ? "a" : "w" });
    let loaded = start;
    try {
      for await (const chunk of Readable.fromWeb(response.body)) {
        hash.update(chunk);
        loaded += chunk.length;
        if (loaded > size) throw new LocalError("download", "The file is bigger than expected.");
        if (!out.write(chunk)) await new Promise((resolve) => out.once("drain", resolve));
        onBytes(loaded);
      }
    } catch (error) {
      if (signal && signal.aborted) throw new LocalError("cancelled");
      throw error instanceof LocalError ? error : new LocalError("download", String((error && error.message) || error));
    } finally {
      await new Promise((resolve) => out.end(resolve));
    }
    if (loaded !== size) throw new LocalError("download", "The download stopped before the end.");
  }
  if (hash.digest("hex") !== sha256) {
    await fs.promises.rm(part, { force: true });
    throw new LocalError("download", "The file downloaded isn't the one expected.");
  }
  await fs.promises.rename(part, target);
  await fs.promises.writeFile(markPath(target), sha256);
};

const unzip = (archive, folder) => new Promise((resolve, reject) => {
  // Windows 10 and later include bsdtar.
  const tar = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe");
  execFile(tar, ["-xf", archive, "-C", folder], { windowsHide: true }, (error) => (error ? reject(new LocalError("download", `The engine could not be unpacked: ${error.message}`)) : resolve()));
});

// One install at a time: two models share the engine and the VAE
let installing = Promise.resolve();
const install = (model, signal, onProgress) => {
  const run = installing.then(async () => {
    if (!engine || !enoughMemory) throw new LocalError("unsupported");
    // A model from the catalog arrives as its whole descriptor: adopted first, so its file
    // joins the download like the rest, and written to live.json only when it has landed
    root();
    const id = typeof model === "string" ? model : "";
    const live = catalogEntries.get(id);
    const alreadyLive = liveEntries.has(id);
    if (live && !alreadyLive) adoptLive(live);
    const spec = modelSpec(id);
    if (!spec) throw new LocalError("other", "Unknown model.");
    const parts = [];
    if (!engineReady()) parts.push({ file: engine, target: path.join(engineDir(), "engine.zip"), engine: true });
    filesOf(id).forEach((key) => parts.push({ file: FILES[key], target: filePath(key) }));
    const total = parts.reduce((sum, one) => sum + one.file.size, 0);
    const done = parts.map(() => 0);
    let told = 0;
    const tell = () => {
      const loaded = done.reduce((sum, one) => sum + one, 0);
      if (loaded === total || loaded - told > total / 500) {
        told = loaded;
        onProgress({ phase: "download", loaded, total });
      }
    };
    // Two at a time: as fast as one big download, and a slow file doesn't hold the rest. One
    // failing stops the other, and the install ends only once both have stopped writing.
    const queue = parts.map((one, index) => ({ one, index }));
    const stop = new AbortController();
    const cancelled = () => stop.abort();
    if (signal) {
      if (signal.aborted) stop.abort();
      else signal.addEventListener("abort", cancelled, { once: true });
    }
    const worker = async () => {
      try {
        for (let next = queue.shift(); next; next = queue.shift()) {
          const { one, index } = next;
          await download(one.file, one.target, stop.signal, (bytes) => {
            done[index] = bytes;
            tell();
          });
          if (one.engine) await unzip(one.target, engineDir());
        }
      } catch (error) {
        stop.abort();
        throw error;
      }
    };
    const ends = await Promise.allSettled([worker(), worker()]);
    if (signal) signal.removeEventListener("abort", cancelled);
    const failures = ends.filter((end) => end.status === "rejected").map((end) => end.reason);
    // The worker stopped by the other says "cancelled": the other's reason is the one to tell
    if (failures.length) {
      if (live && !alreadyLive) forgetLive(id);
      throw failures.find((error) => !(error instanceof LocalError && error.kind === "cancelled")) || failures[0];
    }
    if (live) await persistLive();
    return status();
  });
  installing = run.catch(() => {});
  return run;
};

// A model's own files go; the VAE and the engine stay while another model needs them. After any
// install under way: its files are being written.
const remove = (model) => {
  const run = installing.then(() => removeNow(model));
  installing = run.catch(() => {});
  return run;
};
const removeNow = async (model) => {
  root();
  if (!MODELS[model]) return status();
  if (server && server.model === model) stopServer();
  const kept = new Set(Object.keys(MODELS).filter((other) => other !== model && installed(other)).flatMap(filesOf));
  // A file put in the folder by hand is not the app's to remove: of a model whose sharing files
  // another model still needs, nothing goes
  if (kept.size && filesOf(model).every((key) => kept.has(key))) {
    if (liveEntries.has(model)) { forgetLive(model); await persistLive(); }
    return status();
  }
  for (const key of filesOf(model)) {
    if (kept.has(key)) continue;
    for (const one of [filePath(key), markPath(filePath(key)), `${filePath(key)}.part`]) await fs.promises.rm(one, { force: true });
  }
  if (!kept.size) {
    stopServer();
    await fs.promises.rm(engineDir(), { recursive: true, force: true });
  }
  // A model the catalog brought goes from the list as well as from the disk
  if (model.startsWith("hf:")) {
    forgetLive(model);
    await persistLive();
  }
  return status();
};

/* -------------------------------------- the server ---------------------------------- */

let server = null;
let idleTimer = 0;
// The server's pid, kept while it runs: a server left by an app that didn't close normally (a
// crash, a forced quit) would hold its 5 GB until the computer restarts
const pidPath = () => path.join(root(), "server.pid");
const isOurServer = (pid) => {
  try {
    return /sd-server\.exe/i.test(execFileSync("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], { encoding: "utf8", windowsHide: true }));
  } catch (error) {
    return false;
  }
};
const killLeftover = () => {
  try {
    const pid = Number(fs.readFileSync(pidPath(), "utf8"));
    if (pid > 0 && isOurServer(pid)) process.kill(pid);
  } catch (error) {}
  fs.rmSync(pidPath(), { force: true });
};
// A watchman, apart from the app: if the app goes without stopping the server, the server goes too
const WATCH = "const [app, server] = process.argv.slice(-2).map(Number); const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (error) { return false; } }; setInterval(() => { if (!alive(server)) process.exit(0); if (!alive(app)) { try { process.kill(server); } catch (error) {} process.exit(0); } }, 2000);";
const watch = (pid) => {
  try {
    const watcher = spawn(process.execPath, ["-e", WATCH, String(process.pid), String(pid)], { env: { ELECTRON_RUN_AS_NODE: "1" }, detached: true, stdio: "ignore", windowsHide: true });
    watcher.on("error", () => {});
    watcher.unref();
  } catch (error) {
    console.warn("Local Generative Fill: no watchman for the engine", error.message);
  }
};
const freePort = () => new Promise((resolve, reject) => {
  const probe = net.createServer();
  probe.unref();
  probe.on("error", reject);
  probe.listen(0, "127.0.0.1", () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});
const stopServer = () => {
  clearTimeout(idleTimer);
  if (server && server.proc && server.proc.exitCode === null) server.proc.kill();
  server = null;
  try {
    fs.rmSync(pidPath(), { force: true });
  } catch (error) {}
};
// Whether a picture the engine sent has anything drawn in it. A job after the first could come
// back as a frame of one colour, an engine that lost its place with the graphics card, and that
// frame was laid on the page as a blank layer. Only an 8-bit RGB or RGBA PNG is looked at, all of
// it or not at all: anything this can't read counts as a picture, never as a blank.
const blankPicture = (bytes) => {
  if (bytes.length < 26 || bytes.readUInt32BE(0) !== 0x89504e47 || bytes.readUInt32BE(4) !== 0x0d0a1a0a) return false;
  if (bytes.toString("latin1", 12, 16) !== "IHDR") return false;
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  const depth = bytes[24];
  const colour = bytes[25];
  if (!width || !height || width * height > 2048 * 2048 || depth !== 8 || (colour !== 2 && colour !== 6)) return false;
  const channels = colour === 6 ? 4 : 3;
  // Each row: a byte saying how it was filtered, then its pixels
  const stride = width * channels + 1;
  // The rows, whole: every chunk between the header and the end
  const parts = [];
  for (let at = 8; at + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(at);
    const kind = bytes.toString("latin1", at + 4, at + 8);
    if (kind === "IEND" || at + 12 + length > bytes.length) break;
    if (kind === "IDAT") parts.push(bytes.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  if (!parts.length) return false;
  let rows;
  try {
    rows = zlib.inflateSync(Buffer.concat(parts), { maxOutputLength: height * stride });
  } catch (error) {
    return false;
  }
  if (rows.length < height * stride) return false;
  // Undone one row at a time, as the format says: each row's filter works on the row before it
  const line = Buffer.alloc(width * channels);
  let first = null;
  let other = false;
  for (let y = 0; y < height && !other; y++) {
    const filter = rows[y * stride];
    const from = y * stride + 1;
    const up = y ? line.slice(0) : null;
    for (let at = 0; at < width * channels; at++) {
      const value = rows[from + at];
      const left = at >= channels ? line[at - channels] : 0;
      const above = up ? up[at] : 0;
      const corner = up && at >= channels ? up[at - channels] : 0;
      let add = 0;
      if (filter === 1) add = left;
      else if (filter === 2) add = above;
      else if (filter === 3) add = (left + above) >> 1;
      else if (filter === 4) {
        const guess = left + above - corner;
        const dl = Math.abs(guess - left);
        const du = Math.abs(guess - above);
        const dc = Math.abs(guess - corner);
        add = dl <= du && dl <= dc ? left : du <= dc ? above : corner;
      }
      line[at] = (value + add) & 255;
    }
    if (!first) first = Buffer.from(line);
    else {
      for (let at = 0; at < width * channels && !other; at += channels) {
        for (let k = 0; k < Math.min(3, channels); k++) {
          if (Math.abs(line[at + k] - first[k]) > 2) {
            other = true;
            break;
          }
        }
      }
    }
  }
  return !other;
};
const ask = async (port, route, body, signal) => {
  const response = await fetch(`http://127.0.0.1:${port}${route}`, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal } : { signal });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (error) {}
  if (!response.ok) throw new LocalError("local", (json && json.error && (json.error.message || json.error)) || text.slice(0, 300) || `HTTP ${response.status}`);
  return json;
};
// A model the app downloads: its diffusion model, text encoder, VAE and steps. Null for
// anything else — the folder is the app's to fill, not a place to put models by hand
const modelSpec = (model) => { root(); return MODELS[model] ? Object.assign({ id: model }, MODELS[model]) : null; };
const serverArgs = (one, port) => {
  const args = ["--diffusion-model", filePath(one.diffusion), "--llm", filePath(one.llm), "--vae", filePath(one.vae), "--listen-ip", "127.0.0.1", "--listen-port", String(port)];
  if (one.vision) args.push("--llm_vision", filePath(one.vision));
  if (one.modelArgs) args.push("--model-args", one.modelArgs);
  if (one.rng) args.push("--rng", one.rng);
  return args;
};
const startServer = async (model) => {
  if (server && server.model === model && server.proc.exitCode === null) return server.ready;
  stopServer();
  killLeftover();
  const one = modelSpec(model);
  if (!one) throw new LocalError("notinstalled");
  const port = await freePort();
  const args = serverArgs(one, port);
  const proc = spawn(path.join(engineDir(), engine.server), args, { cwd: engineDir(), windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
  // An engine that can't start at all (missing, blocked by an antivirus) says so at once
  let failed = null;
  proc.on("error", (error) => { failed = error; });
  const lines = [];
  proc.stderr.on("data", (chunk) => {
    lines.push(...String(chunk).split(/[\r\n]+/).filter(Boolean));
    lines.splice(0, Math.max(0, lines.length - 20));
  });
  const current = { model, proc, port, lines };
  server = current;
  if (proc.pid) {
    fs.writeFileSync(pidPath(), String(proc.pid));
    watch(proc.pid);
  }
  current.ready = (async () => {
    const started = Date.now();
    for (;;) {
      if (failed) throw new LocalError("local", `The engine could not start: ${failed.message}`);
      if (proc.exitCode !== null || proc.signalCode) throw new LocalError("local", `The engine stopped: ${lines.slice(-3).join(" / ")}`);
      try {
        await ask(port, "/sdcpp/v1/capabilities");
        return current;
      } catch (error) {
        if (Date.now() - started > START_LIMIT) throw new LocalError("local", "The engine didn't start.");
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
    }
  })();
  current.ready.catch(() => { if (server === current) stopServer(); });
  proc.on("exit", () => { if (server === current) server = null; });
  return current.ready;
};

// One fill at a time: the model takes the whole graphics card
let drawing = Promise.resolve();
// The native server accepts an optional scheduler within sample_params.
const sampleParams = (spec) => ({ sample_method: "euler", sample_steps: spec.steps, ...(spec.scheduler ? { scheduler: spec.scheduler } : {}), ...(spec.flowShift ? { flow_shift: spec.flowShift } : {}), ...(spec.sigmas ? { custom_sigmas: spec.sigmas } : {}), guidance: { txt_cfg: spec.cfg || 1, img_cfg: 1 } });
// Reference edit starts from noise with an image reference. The editor clips the result to the
// selection when placing it; the other models keep their existing img2img and mask request.
const imageRequest = (spec, { image, mask, prompt, width, height }) => {
  const source = Buffer.from(image).toString("base64");
  return {
    prompt: String(prompt || "").slice(0, 4000),
    width: Math.max(64, Math.round(width / (spec.alignment || 16)) * (spec.alignment || 16)),
    height: Math.max(64, Math.round(height / (spec.alignment || 16)) * (spec.alignment || 16)),
    strength: 1,
    seed: -1,
    ...(spec.referenceEdit ? {} : { init_image: source, mask_image: Buffer.from(mask).toString("base64") }),
    ref_images: [source],
    sample_params: sampleParams(spec),
    preview: "proj",
    preview_interval: 1,
    output_format: "png",
  };
};
// One fill with the server as it is. A blank picture means the engine has lost its place with
// the graphics card, which a server alive since the app's start can do: the server is then
// stopped and the fill drawn again on a new one, once.
const fillFrom = async ({ model, image, mask, prompt, width, height }, signal, onProgress) => {
  onProgress({ phase: "start" });
  const { port } = await startServer(model);
  if (signal && signal.aborted) throw new LocalError("cancelled");
  const spec = modelSpec(model) || { steps: 8 };
  const body = imageRequest(spec, { image, mask, prompt, width, height });
  const job = await ask(port, "/sdcpp/v1/img_gen", body);
  const cancel = () => ask(port, `/sdcpp/v1/jobs/${job.id}/cancel`, {}).catch(() => {});
  if (signal) signal.addEventListener("abort", cancel, { once: true });
  if (signal && signal.aborted) cancel();
  try {
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      const now = await ask(port, `/sdcpp/v1/jobs/${job.id}`);
      if (now.preview && now.preview.total_steps) onProgress({ phase: "step", step: now.preview.step, total: now.preview.total_steps });
      if (now.status === "completed") {
        const picture = Buffer.from(now.result.images[0].b64_json, "base64");
        if (blankPicture(picture)) throw new LocalError("blank", "The engine drew an empty picture.");
        return picture;
      }
      if (now.status === "cancelled") throw new LocalError("cancelled");
      if (now.status === "failed") throw new LocalError("local", (now.error && now.error.message) || "The engine failed.");
    }
  } finally {
    if (signal) signal.removeEventListener("abort", cancel);
  }
};
const drawAgain = (error) => error instanceof LocalError && error.kind === "blank";
const generate = ({ model, image, mask, prompt, width, height }, signal, onProgress) => {
  const run = drawing.then(async () => {
    clearTimeout(idleTimer);
    if (!installed(model)) throw new LocalError("notinstalled");
    if (signal && signal.aborted) throw new LocalError("cancelled");
    const asked = { model, image, mask, prompt, width, height };
    try {
      return await fillFrom(asked, signal, onProgress);
    } catch (error) {
      // A blank frame is the engine's, not the request's: a fresh server draws it again
      if (!drawAgain(error) || (signal && signal.aborted)) throw error;
      console.warn("Local Generative Fill: an empty picture, the engine starts again");
      stopServer();
      return await fillFrom(asked, signal, onProgress);
    }
  });
  drawing = run.catch(() => {}).then(() => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(stopServer, IDLE);
  });
  return run;
};

app.on("will-quit", stopServer);
// app.exit() skips will-quit: the server goes all the same
process.on("exit", () => {
  if (server && server.proc && server.proc.exitCode === null) server.proc.kill();
});
// Left by the last session, if it ended badly
if (engine) app.whenReady().then(killLeftover).catch(() => {});

/* ------------------------------------ where they go -------------------------------- */

// A model takes 5 to 6 GB: the first drive is rarely the roomy one. Changing the folder stops
// the engine first (it runs from that folder) and then leaves every download to the new one.
const setFolder = async (folder) => {
  const next = typeof folder === "string" ? folder.trim() : "";
  if (next && !path.isAbsolute(next)) throw new LocalError("other", "The folder must be a full path, such as D:\\AI.");
  // After whatever is being downloaded or copied: those writes go to the folder they started
  // in, and a change halfway would leave them behind
  const run = Promise.all([installing, drawing]).then(async () => {
    if (next === root()) return status();
    stopServer();
    chosen = next;
    hydrated = false;
    // mkdir(file) once sat here and made a directory where the settings belong: every write
    // after it failed, and the folder was forgotten at the next start. The file is made whole.
    await writeChoice(next);
    if (next) await fs.promises.mkdir(root(), { recursive: true });
    return status();
  });
  installing = run.catch(() => {});
  return run;
};
// Free room on the drive the models go to, for the settings to say before 6 GB is downloaded
const FREE_MINIMUM = 1024 ** 3;
const freeSpace = () => {
  const folder = root();
  let probe = folder;
  // The folder may not exist yet: its nearest parent says the drive
  while (probe && !fs.existsSync(probe)) probe = path.dirname(probe) === probe ? "" : path.dirname(probe);
  return new Promise((resolve) => {
    if (!probe) return resolve(null);
    fs.statfs(probe, (error, stats) => {
      if (error || !stats) return resolve(null);
      resolve({ free: stats.bavail * stats.bsize, enough: stats.bavail * stats.bsize >= FREE_MINIMUM });
    });
  });
};
// Folders that have models in them while the app now looks elsewhere: the one before a change,
// the environment's and the app's own. The settings offer to copy them over.
const usedFolders = () => {
  const here = path.resolve(root());
  // The profiles of earlier versions too: an update that changed the profile's name must not
  // look like a lost download
  const places = knownFolders().slice();
  const chosenNow = savedChoice();
  if (chosenNow) places.push(chosenNow);
  return places.filter((one, at, all) => one && path.resolve(one) !== here && all.findIndex((other) => path.resolve(other) === path.resolve(one)) === at && fs.existsSync(one) && holdsModels(one));
};
// The files a model needs, so a copy moves them all: the engine, the weights, and their marks
const filesIn = (folder) => {
  const out = [];
  const look = (dir) => {
    try {
      return fs.readdirSync(dir, { withFileTypes: true });
    } catch (error) {
      return [];
    }
  };
  look(path.join(folder, "models")).forEach((entry) => {
    if (entry.isFile() && entry.name !== "live.json") out.push({ from: path.join(folder, "models", entry.name), to: path.join(root(), "models", entry.name) });
  });
  look(path.join(folder, "engine")).forEach((entry) => {
    if (entry.isFile()) out.push({ from: path.join(folder, "engine", entry.name), to: path.join(engineDir(), entry.name) });
  });
  return out;
};
// Copies the models found in an older folder into the one in use, skipping files already there
// whole. A copy, not a move: an interrupted one loses nothing, and the old folder can be
// looked at before it is deleted by hand.
const migrateNow = async (from, onProgress) => {
  const files = filesIn(from);
  const total = files.reduce((sum, one) => {
    try {
      return sum + fs.statSync(one.from).size;
    } catch (error) {
      return sum;
    }
  }, 0);
  let done = 0;
  for (const one of files) {
    try {
      const { size } = await fs.promises.stat(one.from);
      let whole = false;
      try {
        whole = (await fs.promises.stat(one.to)).size === size;
      } catch (error) {
        whole = false;
      }
      if (!whole) {
        await fs.promises.mkdir(path.dirname(one.to), { recursive: true });
        await fs.promises.copyFile(one.from, `${one.to}.part`);
        await fs.promises.rename(`${one.to}.part`, one.to);
      }
      done += size;
      if (onProgress) onProgress({ phase: "copy", loaded: done, total });
    } catch (error) {
      throw new LocalError("other", `A file could not be copied: ${path.basename(one.from)}`);
    }
  }
  // Merge catalogs instead of overwriting the destination's installed-model registry.
  try {
    const previous = JSON.parse(await fs.promises.readFile(path.join(from, "models", "live.json"), "utf8"));
    root();
    if (Array.isArray(previous)) {
      for (const entry of previous) {
        if (!liveEntries.has(entry.id)) { try { adoptLive(entry); } catch (_) {} }
      }
      await persistLive();
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw new LocalError("other", "The model catalog could not be copied.");
  }
  return status();
};
// Copies wait for downloads and each other, as the downloads do: a half-copied file must not be
// read while it is written
const migrate = (from, onProgress) => {
  const run = Promise.all([installing, drawing]).then(() => migrateNow(from, onProgress));
  installing = run.catch(() => {});
  return run;
};

module.exports = {
  status, catalog, install, remove, generate, stopServer, folder: root, setFolder, freeSpace, usedFolders, migrate, settingsFile, LocalError,
  // The parts a test can run without an engine, a window or a graphics card
  test: { blankPicture, savedFolder, hasChoice, adopted, writeChoice, settingsFile, modelSpec, sampleParams, imageRequest, serverArgs, filesOf, remember: (folder) => { chosen = folder; hydrated = false; } },
};
