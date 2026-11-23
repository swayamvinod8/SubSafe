import { useEffect } from 'react';
import { toast } from 'sonner';

export function useFeedbackToast(error?: string, success?: string) {
  useEffect(() => { if (error) toast.error(error, { duration: 7000 }); }, [error]);
  useEffect(() => { if (success) toast.success(success); }, [success]);
}