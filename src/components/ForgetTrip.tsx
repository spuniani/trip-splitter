"use client";

import { useEffect } from "react";
import { deleteCopy, useTokenFromUrl } from "./offline";
import { forgetRecent } from "./storage";

/** Clears what this phone saved for a link that no longer works. */
export function ForgetTrip() {
  const token = useTokenFromUrl();
  useEffect(() => {
    if (!token) return;
    deleteCopy(token);
    forgetRecent(token);
  }, [token]);
  return null;
}
