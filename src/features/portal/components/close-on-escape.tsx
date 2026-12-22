"use client";

import { useEffect } from "react";

/**
 * Asks the page around the frame to close it: public/widget.js cannot see keys
 * pressed in here. The message says nothing about the visitor, so any parent
 * may receive it.
 */
export const CloseOnEscape = () => {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        window.parent.postMessage("helpdesk:close", "*");
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
  return null;
};
