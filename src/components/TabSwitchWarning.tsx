'use client'

import { useEffect, useState } from "react";
import { useToast } from "@/components/ui/Toast";

export function TabSwitchWarning() {
  const [isTabVisible, setIsTabVisible] = useState(true);
  const { addToast } = useToast();

  useEffect(() => {
    const handleVisibilityChange = () => {
      const nowVisible = document.visibilityState === 'visible';

      if (!nowVisible && isTabVisible) {
        // Trigger 1 SINGLE clean Toast notification when student leaves/switches tab
        addToast({
          title: "Cảnh báo chuyển tab!",
          description: "Hệ thống ghi nhận bạn vừa chuyển tab hoặc rời bài làm.",
          variant: "warning",
          duration: 4000,
        });

      }

      setIsTabVisible(nowVisible);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [isTabVisible, addToast]);

  return null;
}
