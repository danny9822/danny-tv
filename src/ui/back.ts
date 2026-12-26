import { useEffect, useRef } from 'react';
const stack: { current: () => boolean }[] = [];
/** handler vraća true ako je sam obradio tipku Natrag */
export function useBack(handler: () => boolean, on = true) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!on) return;
    stack.push(ref);
    return () => { stack.splice(stack.indexOf(ref), 1); };
  }, [on]);
}
export function handleBack(): boolean {
  for (let i = stack.length - 1; i >= 0; i--) if (stack[i].current()) return true;
  return false;
}
