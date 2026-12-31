'use client';

import { useMutation } from '@tanstack/react-query';
import { toast } from '@/components/ui/toast';
import { api } from './api';

/**
 * Signing in or out changes what every page may show, so both load the next page afresh instead of
 * patching what is on screen.
 */
export const enter = (to: string) => location.assign(to);

export const useSignOut = () =>
  useMutation({ mutationFn: () => api('/auth/logout', { method: 'POST' }), onSuccess: () => enter('/'), onError: (err) => toast.error(err) });
