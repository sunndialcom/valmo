import { publishDrsPickerIdentity } from '../../views/pod/drs-closure';

export default defineContentScript({
  matches: ['https://console.valmo.in/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    document.addEventListener('valmo:read-drs-picker-identity', publishDrsPickerIdentity, true);
  },
});
