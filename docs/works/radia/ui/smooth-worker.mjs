import {smooth3} from './volume.mjs';
onmessage=({data})=>{const pixels=smooth3(data.arr,data.d);postMessage(pixels,[pixels.buffer])};
