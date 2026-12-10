import { useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query";

/**
 * A mutation that shows its result right away and rolls back if the server refuses it, for
 * taps made mid-class that shouldn't wait for the network. `apply` returns the cached data
 * as it will look once saved.
 */
export function useOptimisticMutation<Data, Vars>(
  queryKey: QueryKey,
  mutationFn: (vars: Vars) => Promise<unknown>,
  apply: (data: Data, vars: Vars) => Data,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: queryKey,
    mutationFn,
    onMutate: async (vars: Vars) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<Data>(queryKey);
      if (previous !== undefined) queryClient.setQueryData<Data>(queryKey, apply(previous, vars));
      return { previous };
    },
    onError: (_error, _vars, context) => queryClient.setQueryData(queryKey, context?.previous),
    onSettled: () => {
      // With several taps in flight, only the last one refetches: an earlier answer from the
      // server would briefly undo the later taps.
      if (queryClient.isMutating({ mutationKey: queryKey }) === 1) return queryClient.invalidateQueries({ queryKey });
    },
  });
}
