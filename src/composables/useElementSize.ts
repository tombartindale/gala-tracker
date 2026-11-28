import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'

/** Tracks an element's content size, so SVG charts can draw at real pixel size. */
export function useElementSize(el: Ref<HTMLElement | null>) {
  const width = ref(0)
  const height = ref(0)
  let ro: ResizeObserver | null = null
  onMounted(() => {
    if (!el.value) return
    ro = new ResizeObserver(([entry]) => {
      width.value = entry.contentRect.width
      height.value = entry.contentRect.height
    })
    ro.observe(el.value)
  })
  onBeforeUnmount(() => ro?.disconnect())
  return { width, height }
}
