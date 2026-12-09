import {
  DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { arrayMove, sortableKeyboardCoordinates } from "@dnd-kit/sortable";

const useSortableIds = (ids: number[], onReorder: (ids: number[]) => void) => {
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) {
      onReorder(
        arrayMove(
          ids,
          ids.indexOf(Number(active.id)),
          ids.indexOf(Number(over.id))
        )
      );
    }
  };
  return { sensors, onDragEnd };
};

export default useSortableIds;
