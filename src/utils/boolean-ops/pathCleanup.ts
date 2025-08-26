import paper from 'paper';
import { SvgPath } from '@/types';

/**
 * Cleans a given SVG path by removing self-intersections using Paper.js's boolean operations.
 * This is achieved by uniting the path with itself.
 *
 * @param path - The SvgPath shape to clean.
 * @returns An array of objects containing the 'd' attribute of the cleaned paths.
 */
export const cleanPath = (path: SvgPath): Pick<SvgPath, 'd'>[] => {
  // 1. Setup a headless paper.js project
  const project = new paper.Project();
  
  try {
    // 2. Create a paper.js path from the SVG 'd' attribute
    const paperPath = new paper.Path(path.attrs.d);
    
    // 3. Ensure the path is treated as a closed shape for the boolean operation
    paperPath.closed = true;

    // 4. The core logic: unite the path with itself to resolve self-intersections.
    const resultPath = paperPath.unite(paperPath);

    if (!resultPath || resultPath.isEmpty()) {
      return [];
    }

    const cleanedPaths: Pick<SvgPath, 'd'>[] = [];

    // 5. The result can be a single Path or a CompoundPath (if split into multiple shapes)
    if (resultPath instanceof paper.CompoundPath) {
      resultPath.children.forEach(child => {
        if (child instanceof paper.Path) {
          cleanedPaths.push({ d: child.pathData });
        }
      });
    } else if (resultPath instanceof paper.Path) {
      cleanedPaths.push({ d: resultPath.pathData });
    }

    return cleanedPaths;

  } catch (error) {
    console.error('[Clean Path] An error occurred in Paper.js processing:', error);
    return [];
  } finally {
    // 6. Clean up the temporary project
    project.remove();
  }
};