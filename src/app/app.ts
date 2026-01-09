import { Component, effect, signal } from '@angular/core';
import { CdkDrag, CdkDragDrop, CdkDropList, CdkDropListGroup, moveItemInArray, transferArrayItem, CdkDragPreview } from '@angular/cdk/drag-drop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import Swal from 'sweetalert2';

interface Position {
  id: string;
  name: string;
  section: string;
  parentId?: string | null;
  levelIndex?: number;
}

interface Level {
  id: number;
  name: string;
  positions: Position[];
}

@Component({
  selector: 'app-root',
  imports: [CdkDrag, CdkDropList, CdkDropListGroup, CdkDragPreview, CommonModule, FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App {
  levels = signal<Level[]>([]);
  availablePositions = signal<Position[]>([]);

  showPositionModal = signal<boolean>(false);
  showParentSelectModal = signal<boolean>(false);

  newPosition: Position = { id: '', name: '', section: '' };

  tempDroppedPosition: { item: Position, previousContainer: any, currentIndex: number, levelIndex: number } | null = null;
  possibleParents = signal<Position[]>([]);

  lines = signal<{ x1: number, y1: number, x2: number, y2: number }[]>([]);

  constructor() {
    this.addLevel();

    effect(() => {
      const levels = this.levels();
      setTimeout(() => {
        this.updateLines();
      }, 100);
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', () => this.updateLines());
      setInterval(() => this.updateLines(), 500);
    }
  }

  addLevel() {
    this.levels.update(levels => [
      ...levels,
      {
        id: Date.now(),
        name: `Level ${levels.length + 1}`,
        positions: []
      }
    ]);
  }

  openAddPositionModal() {
    this.newPosition = { id: '', name: '', section: '' };
    this.showPositionModal.set(true);
  }

  savePosition() {
    if (this.newPosition.name && this.newPosition.section) {
      const pos: Position = {
        ...this.newPosition,
        id: `pos-${Date.now()}`
      };
      this.availablePositions.update(p => [...p, pos]);
      this.showPositionModal.set(false);
    }
  }

  cancelPositionModal() {
    this.showPositionModal.set(false);
  }

  updateLines() {
    const newLines: { x1: number, y1: number, x2: number, y2: number }[] = [];
    const container = document.getElementById('chart-container');

    if (!container) return;
    const containerRect = container.getBoundingClientRect();

    this.levels().forEach(level => {
      level.positions.forEach(pos => {
        if (pos.parentId) {
          const parentEl = document.getElementById(pos.parentId);
          const childEl = document.getElementById(pos.id);

          if (parentEl && childEl) {
            const parentRect = parentEl.getBoundingClientRect();
            const childRect = childEl.getBoundingClientRect();

            newLines.push({
              x1: parentRect.left + parentRect.width / 2 - containerRect.left,
              y1: parentRect.bottom - containerRect.top,
              x2: childRect.left + childRect.width / 2 - containerRect.left,
              y2: childRect.top - containerRect.top
            });
          }
        }
      });
    });

    this.lines.set(newLines);
  }

  onDragMoved(event: any) {
    this.updateLines();
  }


  canDrop = (item: CdkDrag<Position>, list: CdkDropList) => {
    const targetLevelIndex = parseInt(list.id.replace('level-', ''), 10);

    if (targetLevelIndex === 0) return true;

    const levels = this.levels();
    if (targetLevelIndex > 0 && levels[targetLevelIndex - 1].positions.length > 0) {
      return true;
    }

    return false;
  };


  onDrop(event: CdkDragDrop<Position[]>) {
    if (event.previousContainer === event.container) {
      moveItemInArray(event.container.data, event.previousIndex, event.currentIndex);
      this.levels.update(levels => [...levels]);
      setTimeout(() => this.updateLines(), 50);
    } else {
      const droppedItem = event.previousContainer.data[event.previousIndex];
      const targetLevelIndex = parseInt(event.container.id.replace('level-', ''), 10);

      if (targetLevelIndex === 0) {
        droppedItem.levelIndex = 0;
        droppedItem.parentId = null;
        transferArrayItem(
          event.previousContainer.data,
          event.container.data,
          event.previousIndex,
          event.currentIndex,
        );
        this.levels.update(levels => [...levels]);
        if (event.previousContainer.id === 'available-list') {
          this.availablePositions.update(items => [...items]);
        }
        setTimeout(() => this.updateLines(), 50);
      } else {
        const potentialParents = this.levels()[targetLevelIndex - 1].positions;
        this.possibleParents.set(potentialParents);

        this.tempDroppedPosition = {
          item: droppedItem,
          previousContainer: event.previousContainer,
          currentIndex: event.currentIndex,
          levelIndex: targetLevelIndex
        };

        this.showParentSelectModal.set(true);
      }
    }
  }

  selectParent(parentId: string) {
    if (this.tempDroppedPosition) {
      const { item, previousContainer, currentIndex, levelIndex } = this.tempDroppedPosition;
      item.parentId = parentId;
      item.levelIndex = levelIndex;

      if (previousContainer.id === 'available-list') {
        this.availablePositions.update(prev => prev.filter(p => p.id !== item.id));
      } else {
        const prevLevelIndex = parseInt(previousContainer.id.replace('level-', ''), 10);
        this.levels.update(levels => {
          const newLevels = [...levels];
          newLevels[prevLevelIndex].positions = newLevels[prevLevelIndex].positions.filter(p => p.id !== item.id);
          return newLevels;
        });
      }

      this.levels.update(levels => {
        const newLevels = [...levels];
        newLevels[levelIndex].positions.splice(currentIndex, 0, item);
        return newLevels;
      });

      this.closeParentModal();
      setTimeout(() => this.updateLines(), 50);
    }
  }

  closeParentModal() {
    this.showParentSelectModal.set(false);
    this.tempDroppedPosition = null;
    this.possibleParents.set([]);
  }

  getParentName(parentId: string | null | undefined): string {
    if (!parentId) return '';


    for (const level of this.levels()) {
      const parent = level.positions.find(p => p.id === parentId);
      if (parent) return parent.name;
    }

    const parent = this.availablePositions().find(p => p.id === parentId);
    if (parent) return parent.name;

    return 'Unknown';
  }


  confirmDelete(position: Position, event: Event) {
    event.stopPropagation();

    const descendants = this.getAllDescendants(position);
    const count = descendants.length;

    const title = 'Remove Position?';
    const text = count > 0
      ? `You are about to remove "${position.name}" and ${count} reporting position(s) from the chart. They will return to the pool.`
      : `You are about to remove "${position.name}" from the chart and return it to the pool.`;

    Swal.fire({
      title: title,
      text: text,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#f59e0b',
      cancelButtonColor: '#3085d6',
      confirmButtonText: 'Yes, remove them!'
    }).then((result) => {
      if (result.isConfirmed) {
        this.deletePosition(position, descendants);
        Swal.fire(
          'Removed!',
          'Positions have been returned to the pool.',
          'success'
        );
      }
    });
  }

  getAllDescendants(position: Position): Position[] {
    let descendants: Position[] = [];
    const directChildren: Position[] = [];

    this.levels().forEach(level => {
      level.positions.forEach(p => {
        if (p.parentId === position.id) {
          directChildren.push(p);
        }
      });
    });

    descendants = [...directChildren];
    directChildren.forEach(child => {
      descendants = [...descendants, ...this.getAllDescendants(child)];
    });

    return descendants;
  }


  deletePosition(target: Position, descendants: Position[]) {
    const itemsToReturn = [target, ...descendants].map(item => {
      return {
        ...item,
        parentId: null,
        levelIndex: undefined
      };
    });

    const idsToRemove = new Set(itemsToReturn.map(p => p.id));

    this.levels.update(levels => {
      return levels.map(level => ({
        ...level,
        positions: level.positions.filter(p => !idsToRemove.has(p.id))
      }));
    });

    this.availablePositions.update(positions => {
      const currentIds = new Set(positions.map(p => p.id));
      const newItems = itemsToReturn.filter(p => !currentIds.has(p.id));
      return [...positions, ...newItems];
    });

    setTimeout(() => this.updateLines(), 50);
  }


  confirmDeleteFromPool(position: Position, event: Event) {
    event.stopPropagation();

    Swal.fire({
      title: 'Permanently Delete?',
      text: `Are you sure you want to delete "${position.name}" forever? This action cannot be undone.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#d33',
      cancelButtonColor: '#3085d6',
      confirmButtonText: 'Yes, delete it!'
    }).then((result) => {
      if (result.isConfirmed) {
        this.availablePositions.update(items => items.filter(p => p.id !== position.id));
        Swal.fire(
          'Deleted!',
          'The position has been permanently removed.',
          'success'
        );
      }
    });
  }


  confirmDeleteLevel(index: number, event: Event) {
    event.stopPropagation();

    const totalLevels = this.levels().length;
    const levelsToRemove = totalLevels - index;

    let positionCount = 0;
    for (let i = index; i < totalLevels; i++) {
      positionCount += this.levels()[i].positions.length;
    }

    const title = 'Remove Levels?';
    const text = levelsToRemove > 1
      ? `This will remove Level ${index + 1} and all ${levelsToRemove - 1} level(s) below it.\n\n${positionCount} position(s) will be returned to the pool.`
      : `This will remove Level ${index + 1}.\n\n${positionCount} position(s) will be returned to the pool.`;

    Swal.fire({
      title: title,
      text: text,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#f59e0b',
      cancelButtonColor: '#3085d6',
      confirmButtonText: 'Yes, remove them!'
    }).then((result) => {
      if (result.isConfirmed) {
        this.deleteLevel(index);
        Swal.fire('Removed!', 'Levels have been removed and positions returned to pool.', 'success');
      }
    });
  }


  deleteLevel(startIndex: number) {
    const levels = this.levels();
    const levelsToDelete = levels.slice(startIndex);

    const positionsToreturn: Position[] = [];
    levelsToDelete.forEach(level => {
      positionsToreturn.push(...level.positions);
    });

    const cleanedPositions = positionsToreturn.map(p => ({
      ...p,
      parentId: null,
      levelIndex: undefined
    }));

    this.levels.update(prev => prev.slice(0, startIndex));

    this.availablePositions.update(prev => {
      const currentIds = new Set(prev.map(p => p.id));
      const newItems = cleanedPositions.filter(p => !currentIds.has(p.id));
      return [...prev, ...newItems];
    });

    setTimeout(() => this.updateLines(), 50);
  }
}
