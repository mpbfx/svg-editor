import { tag, Component } from 'omi'

import { executeWithHistory, addHistoryItem } from '@/store/historyState'
import { addElement } from '@/store/shapesState'
import { setActiveTool } from '@/store/uiState'

@tag('history-demo')
export default class HistoryDemo extends Component {
  static css = `
    .demo-container {
      padding: 20px;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    }
    
    .demo-title {
      font-size: 18px;
      font-weight: 600;
      margin-bottom: 16px;
      color: #333;
    }
    
    .demo-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      margin-bottom: 20px;
    }
    
    .demo-button {
      padding: 8px 16px;
      background-color: #f0f9ff;
      border: 1px solid #bae6fd;
      border-radius: 4px;
      cursor: pointer;
      font-size: 14px;
      color: #0369a1;
      transition: all 0.2s;
    }
    
    .demo-button:hover {
      background-color: #e0f2fe;
      border-color: #7dd3fc;
    }
    
    .demo-description {
      font-size: 14px;
      color: #666;
      line-height: 1.5;
      margin-top: 20px;
    }
  `

  addRectangle = () => {
    executeWithHistory('添加矩形', () => {
      addElement({
        id: `rect-${Date.now()}`,
        type: 'rectangle',
        layerId: 'default-layer',
        visible: true,
        attrs: {
          x: Math.random() * 300,
          y: Math.random() * 200,
          width: 80 + Math.random() * 70,
          height: 40 + Math.random() * 60,
        },
        style: {
          fill: `hsl(${Math.random() * 360}, 70%, 80%)`,
          stroke: '#333',
          strokeWidth: 1,
        },
        transform: {
          x: Math.random() * 300,
          y: Math.random() * 200,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
        },
      })
    })
  }

  addCircle = () => {
    executeWithHistory('添加圆形', () => {
      addElement({
        id: `circle-${Date.now()}`,
        type: 'circle',
        layerId: 'default-layer',
        visible: true,
        attrs: {
          x: Math.random() * 300,
          y: Math.random() * 200,
          radius: 20 + Math.random() * 30,
        },
        style: {
          fill: `hsl(${Math.random() * 360}, 70%, 80%)`,
          stroke: '#333',
          strokeWidth: 1,
        },
        transform: {
          x: Math.random() * 300,
          y: Math.random() * 200,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
        },
      })
    })
  }

  changeTool = () => {
    const tools = ['select', 'rectangle', 'circle', 'pen']
    const randomTool = tools[Math.floor(Math.random() * tools.length)]
    setActiveTool(randomTool as any)
    addHistoryItem(`切换工具为${randomTool}`)
  }

  addMultipleShapes = () => {
    executeWithHistory('批量添加图形', () => {
      // 添加一个矩形
      addElement({
        id: `rect-${Date.now()}-1`,
        type: 'rectangle',
        layerId: 'default-layer',
        visible: true,
        attrs: {
          x: 50,
          y: 50,
          width: 100,
          height: 60,
        },
        style: {
          fill: '#bfdbfe',
          stroke: '#333',
          strokeWidth: 1,
        },
        transform: {
          x: 50,
          y: 50,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
        },
      })

      // 添加一个圆形
      addElement({
        id: `circle-${Date.now()}-2`,
        type: 'circle',
        layerId: 'default-layer',
        visible: true,
        attrs: {
          x: 200,
          y: 100,
          radius: 30,
        },
        style: {
          fill: '#ddd6fe',
          stroke: '#333',
          strokeWidth: 1,
        },
        transform: {
          x: 200,
          y: 100,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
        },
      })
    })
  }

  render() {
    return (
      <div class="demo-container">
        <div class="demo-title">历史记录演示</div>
        <div class="demo-actions">
          <button class="demo-button" onClick={this.addRectangle}>
            添加矩形
          </button>
          <button class="demo-button" onClick={this.addCircle}>
            添加圆形
          </button>
          <button class="demo-button" onClick={this.changeTool}>
            切换工具
          </button>
          <button class="demo-button" onClick={this.addMultipleShapes}>
            批量添加
          </button>
        </div>
        <div class="demo-description">
          <p>
            点击上面的按钮执行操作，然后查看顶部的历史记录面板。每个操作都会自动记录到历史记录中。
          </p>
          <p>你可以通过点击历史记录项来恢复到之前的状态，或者使用撤销/重做功能。</p>
          <p style="color:red; font-size: 12px;">
            这里提供一个demo给大家参考如何使用这个历史功能的方式,后续正式上线会删掉这部分代码
          </p>
        </div>
      </div>
    )
  }
}
