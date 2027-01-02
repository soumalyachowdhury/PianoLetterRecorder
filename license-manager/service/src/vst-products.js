// Separate from legacy Piano Recorder feature names. Old clients validate that
// array strictly, so VST products must never be inserted into payload.features.
export const VST_PRODUCTS=Object.freeze({
 'melodiverse-instruments':'Melodiverse Instruments',
 'melodiverse-vocal-space':'Melodiverse Vocal Space',
 'melodiverse-transcribe':'Melodiverse Capture & Transcribe',
 'melodiverse-audio-to-midi':'Melodiverse Audio to MIDI',
 'melodiverse-master-mic':'Melodiverse Master Mic'
});
export function vstProducts(value=[]){
 if(!Array.isArray(value)||value.some(id=>typeof id!=='string'||!Object.hasOwn(VST_PRODUCTS,id)))throw new TypeError('Choose only supported VST products');
 return [...new Set(value)].sort();
}
