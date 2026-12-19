import { useEffect } from "react";

// Calls clear() about 4 seconds after `value` is set (e.g. a success
// message), so old messages don't linger. Pass "" to skip, for example
// for error messages that should stay until the next action.
export default function useAutoHide(value, clear, delay = 4000) {
  useEffect(() => {
    if (!value) return undefined;

    const timer = setTimeout(clear, delay);
    return () => clearTimeout(timer);
    // Restart only when the message changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
}
