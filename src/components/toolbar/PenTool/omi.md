Add Omi in One Minute
Install
bash
npm i omi
Usage
tsx
import { render, signal, tag, Component, h } from 'omi'

const count = signal(0)

function add() {
  count.value++
}

function sub() {
  count.value--
}

@tag('counter-demo')
class CounterDemo extends Component {
  static css = 'span { color: red; }'

  render() {
    return (
      <>
        <button onClick={sub}>-</button>
        <span>{count.value}</span>
        <button onClick={add}>+</button>
      </>
    )
  }
}

render(<counter-demo />, document.body)
This code is a simple counter application created using the Omi framework.

First, we import several functions and classes from the 'omi' module, including render, signal, tag, Component, and h.
Then, we create a signal named count and initialize it to 0. Signals are a type of reactive data source in Omi. When the value of a signal changes, all components that use this signal will be re-rendered. Next, we define two functions add and sub, which are used to increase and decrease the value of count, respectively.
Then, we define a component named CounterDemo. This component uses the @tag decorator to specify its HTML tag name as 'counter-demo'. This component has a static property css for defining scoped styles, and a render method for defining the content of the component.
Finally, we use the render function to render the CounterDemo component to document.body.
Getting started, Congratulations!

Using OMI CLI
To quickly create an Omi + Vite + TS/JS project:

bash
$ npx omi-cli init my-app    # or create js project by: npx omi-cli init-js my-app
$ cd my-app           
$ npm start           # develop
$ npm run build       # release
To quickly create an Omi + Router + Signal + Suspense + Tailwindcss + Vite + TS project:

bash
$ npx omi-cli init-spa my-app  
$ cd my-app           
$ npm start           # develop
$ npm run build       # release
Reactivity
Deep Dive into Reactive Signals
In this tutorial, we will learn how to build a simple reactive system using the code above. We will introduce the concepts of signal, computed, and effect, and how to use them to build reactive applications.

Understanding signal A signal is an object that wraps a value. A signal is an object with a .value property that holds a value accessed via .value. It has an important characteristic: the value of the signal can change, but the signal itself always remains constant. It allows you to observe and modify this value. When the value changes, it notifies all functions that depend on this value. We can use the signal function to create a signal object.

tsx
const counter = signal(0);
The above code creates a signal object with an initial value of 0. We can use the value property to access and modify the value of the signal.

tsx
console.log(counter.value); // Outputs 0
Creating Computed Properties with computed
A computed is a Signal that is calculated based on other signal values. When the value of the dependent signal changes, the value of the computed signal will automatically update.

We can use the computed function to create a computed Signal.

tsx
const counter = signal(0);
const doubledCounter = computed(() => counter.value * 2);

console.log(doubledCounter.value); // Outputs 0

counter.value = 1;
console.log(doubledCounter.value); // Outputs 2
The above code creates a computed Signal named doubledCounter, whose value is always twice the value of counter.

Using peek to Sneak Peek at signal Values
tsx
const name = signal('Dnt')
const surname = signal('Zhang')
const fullName = computed(() => name.peek() + ' ' + surname.value)

let effectTimes = 0
effect(() => {
  // Accessing fullName.value will trigger dependency
  fullName.value
  effectTimes++
})

name.value = 'John'
// Because peek does not trigger dependency, effectTimes is still 1
expect(effectTimes).toBe(1)
Using effect to Track Dependencies
Effect is a feature that allows us to track changes in signal values within a function. When we access a signal's value in an effect function, the function will automatically track changes in this value. When the signal value changes, the Effect function will rerun.

We can use the effect function to create an Effect.

tsx
const counter = signal(0)

const dispose = effect(() => {
  console.log(`Counter:${counter.value}`)
})

// Stop tracking dependencies
dispose()
The above code will output the new value when the counter value changes. For example, when we change the counter value to 1, the Effect function will output "Counter: 1".

Using update to Trigger effect
tsx
const testSignal = signal([1,2,3])
let effectTimes = 0
effect(() => {
  console.log(testSignal.value)
  effectTimes++
})
testSignal.value.push(4)
// Like testSignal.value = testSignal.value, it will trigger effect
testSignal.update()
expect(effectTimes).toBe(2)
Conclusion
In this tutorial, we learned how to build a reactive system using signal, computed, and effect. We understood how to create signal objects, how to use effect functions to track dependencies, how to create computed properties with computed, and how to use batch for batch updates.

Now, you have understood how to use these basic concepts to build reactive applications. Try to use this knowledge to create your own reactive system, and continue to learn and practice to improve your skills.
Props
Usage
Transfer data to sub elements through props, such as:

tsx
import { Component, define, render } from 'omi'

@tag('my-element')
class MyElement extends Component {
  render(props) {
    return (
      <h1>Hello, {props.name}!</h1>
    )
  }
}
Using element:

tsx
<my-element name="world"></my-element>
You can also pass any type of data to props:

tsx
@tag('my-element')
class MyElement extends Component {
  render(props) {
    return (
      <h1>Hello, {props.myObj.name}!</h1>
    )
  }
}
Using element:

tsx
<my-element myObj={{ name: 'world' }}></my-element>
You can set the default value by the static defaultProps property，use static propTypes to set the type:

tsx
@tag('my-element')
class MyElement extends Component {
  static defaultProps = {
    name: 'Omi',
    myAge: 18
  }

  // It's not mandatory to define propTypes. You only need to define them when you are writing components using Omi independently.
  static propTypes = {
    name: String,
    myAge: Number,
    // Also supports multiple types of attributes
    color: [String, Array]
  }
  
  render(props) {
    return (
      <h1>Hello, {props.name}! Age {props.myAge}</h1>
    )
  }
}
Special attention should be paid to adding static propTypes if your custom elements want to be used directly in other frameworks or without frameworks. For example, it can be used directly in the body:

html
<body>
  <my-element name="dntzhang" my-age="20"></my-element>
</body>
Merging Definitions
If you don't want to define them separately, you can merge them into the static props definition, which will also combine existing definitions.

tsx
  static props = {
    count: {
      type: Number,
      default: 0,
      changed(newValue, oldValue) {
        this.state.count = newValue
        this.update()
      }
    }
  }
The TypeScript type definition for props is as follows:

ts
type PropType = String | Number | Boolean | Array<any> | Object | Array<PropType>;

type Props =  {
  [key: string]: {
    type?: PropType;
    default?: any;
    reflect?: boolean | ((value: any) => any);
    changed?: (newValue: any, oldValue: any) => void;
  }
}
CSS
CSS Basic Capabilities
You can directly use a string to write styles for HTML, and it won't pollute the global styles:

tsx
import { Component, h } from 'omi'

@tag('my-element')
class MyElement extends Component {
  // Scoped CSS
  static css = 'h1 { color: red }' 

  render() {
    return (
      <h1>Hello, world!</h1>
    )
  }
}
Of course, you can import resource strings through Vite, so you can write your CSS in a CSS file.

tsx
import cssString from './xxx.css?raw'

@tag('my-element')
class MyElement extends Component {
  // Scoped CSS
  static css = cssString
  ...
  ...
Sharing Styles
tsx
import { render, tag, Component, h, css } from 'omi'

// Define shared styles
const style = css`p { color: green; }`

@tag('el-a')
class ElA extends Component {
  static css = [style]

  render() {
    return (
      <>
        <h3>ElA</h3>
        <p>I am green.</p>
      </>
    )
  }
}

@tag('el-b')
class ElB extends Component {
  // Can override and stack shared styles
  static css = [style, 'h3 { color: red; }']

  render() {
    return (
      <>
        <h3>ElB</h3>
        <p>I am green.</p>
      </>
    )
  }
}
In this example, we define a shared style that makes all <p> elements green. We then apply this style to two components, ElA and ElB. In ElB, we also add another style that makes all <h3> elements red, demonstrating how shared styles can be overridden and stacked.
Event
Event Binding
tsx
import { Component, h } from 'omi'

@tag('my-element')
class MyElement extends Component {
  onClick = (evt) => {
    alert('Hello Omi!')
  }

  render() {
    return (
      <h1 onClick={this.onClick}>Hello, world!</h1>
    )
  }
}
Using the bind decorator instead of the arrow function to automatically bind this:

tsx
import { Component, h, bind } from 'omi'

@tag('my-element')
class MyElement extends Component {
  @bind
  onClick(evt) {
    alert('Hello Omi!')
  }

  render() {
    return (
      <h1 onClick={this.onClick}>Hello, world!</h1>
    )
  }
}
Custom Event
tsx
@tag('my-element')
class MyElement extends Component {
  onClick = (evt) => {
    this.fire('my-event', { name: 'abc' })
  }

  render(props) {
    return (
      <h1 onClick={this.onClick}>Hello, world!</h1>
    )
  }
}
Then bind events on your custom elements:

tsx
<my-element onMyEvent={(evt) => { alert(evt.detail.name) }}></my-element>
or:

js
myElement.addEventListener('my-event', (evt) => {})
Fire triggers a custom event by this.fire. The first parameter of fire is the name of the event, and the second parameter is the data passed. The transmitted data can be obtained by `evt.detail'.
Ref
Usage
tsx
@tag('my-element')
class MyElement extends Component {
  onClick = (evt) => {
    console.log(this.h1)
  }

  render(props) {
    return (
      <div>
        <h1 ref={e => { this.h1 = e }} onClick={this.onClick}>Hello, world!</h1>
      </div>
    )
  }
}
Add ref = {e => {this. anyNameYouWant = e} to the element, and then you can access the element using this. anyNameYouWant in the JS code. You can improve the performance of update in two ways:

Assignment ahead of time
createRef
Assignment ahead of time
tsx
@tag('my-element')
class MyElement extends Component {
  onClick = (evt) => {
    console.log(this.h1)
  }

  myRef = e => { this.h1 = e }

  render(props) {
    return (
      <div>
        <h1 ref={this.myRef} onClick={this.onClick}>Hello, world!</h1>
      </div>
    )
  }
}
createRef
tsx
define('my-element', class extends Component {
  onClick = (evt) => {
    console.log(this.myRef.current)  //h1
  }

  myRef = createRef()

  render(props) {
    return (
      <div>
        <h1 ref={this.myRef} onClick={this.onClick}>Hello, world!</h1>
      </div>
    )
  }
})
Slot
Usage
Here we take the button as an example to illustrate the slot.

html
<o-button>I'm button text</o-button>
Look at the source code:

tsx
@tag('o-button')
export default class Button extends Component {
  ...
  ...
  ...
  
  render(props) {

    return <button disabled={props.disabled} {...extractClass(props, 'o-button', {
      ['o-button-' + props.type]: props.type,
      ['o-button-' + props.size]: props.size,
      'is-plain': props.plain,
      'is-round': props.round,
      'is-circle': props.circle,
      'is-disabled': props.disabled,
      'is-block': props.block
    })}>
      {props.text}
      <slot></slot>
    </button>
  }
}
Then why support props.text? This is because if you import the relevant JS after using the custom tag, the content in the slot will be directly displayed in the page, bringing bad user experience. Therefore, if you cannot import the JS of the custom component in advance, you can use the following methods to achieve the same effect and avoid the above problems:

html
<o-button text="I'm button text"></o-button>
Named Slot
A named slot can specify where to insert.

html
<o-el>
  <span slot="abc"></span>
  <span slot="def"></span>
</o-el>
Component definition:

tsx
@tag('o-el')
export default class Button extends Component {
  
  render(props) {
    return <div>
      <slot name="abc"></slot>
      <div>Some Info</div>
      <slot name="def"></slot>
    </div>
  }
}
Style for ShadowDOM and LightDOM
ShadowDOM
::part() pseudo-element
:host-context selector
:host selector
:host selector and classes
CSS vars
LightDOM
::slotted() pseudo-selector
Provide / Inject
It is sometimes very troublesome to pass props down across multiple levels. At this time, you can use provide and inject to pass props across component levels.

Provide
tsx
@tag('parent-el')
class MyElement extends Component {

  provide = {
    name: 'omi'
  }

  render() {
    return <child-el></child-el>
  }
}
Inject
Not just children, can be injected into all descendant elements.

tsx
@tag('child-el')
class MyElement extends Component {

  inject = ['name']

  render() {
    //output: <div>omi</div>
    return <div>{this.injection.name}</div>
  }
}
Lifecycle
Usage
Lifecycle method	When it gets called
install	before the component gets mounted to the DOM
installed	after the component gets mounted to the DOM
ready	when the component's properties, events, etc. are prepared and ready to use. This typically occurs asynchronously after the installed lifecycle
uninstall	prior to removal from the DOM
beforeUpdate	before update
updated	after update
beforeRender	before render()
rendered	after render(),the first parameter is the virtual DOM, which can be changed to change the rendering result
receiveProps	parent element re-render will trigger it, return false will prevent update action
For example:

tsx
import { render, Component, tag } from 'omi'

@tag('my-timer')
class MyTimer extends Component {
  data = {
    seconds: 0
  }

  tick() {
    this.data.seconds++
    this.update()
  }

  install() {
    this.interval = setInterval(() => this.tick(), 1000)
  }

  uninstall() {
    clearInterval(this.interval)
  }

  render() {
    return <div>Seconds: {this.data.seconds}</div>
  }
}

render(<my-timer />, 'body')
Listening in Component Tags
tsx
import { render, Component, tag } from 'omi'

@tag('my-element')
class MyElement extends Component {
  render() {
    return <div>el</div>
  }
}

@tag('my-app')
class MyElement extends Component {
  render() {
    return (
      <my-element
        onInstalled={
          (evt: CustomEvent) => {
            updateMenu(evt.detail)
          }}>
      </my-element>
    )
  }
}
render(<my-timer />, 'body')
Component users can listen to the lifecycle events of the component on the component tag, as in the example above, where the user can listen to the installed event of the component, and evt.detail is the component my-element itself.
Directive
Usage
Omi's directive capabilities allow you to use custom directives in your DOM, enabling you to manipulate and process the DOM at runtime.

Here's a simple example of an Omi directive:

tsx
import { tag, render, Component, registerDirective, h } from 'omi'

registerDirective('test', (el, exp) => {
  el.style.cssText = exp
})

@tag('my-app')
class MyApp extends Component {
  static css = `div {color: red;}`

  render() {
    return (
      <div o-test="color:blue;">Hello Omi!</div>
    )
  }
}

render(<my-app />, 'body')
Mixin
Usage
This is a simple Omi application example that demonstrates how to use the mixin function to add a mixin object to a component. In this example, we create a mixin object containing the property a and add it to the MyApp component. Then, in the component's render method, we can access the property a from the mixin using this.a.

Code example:

tsx
import { tag, Component, h, render, mixin } from 'omi'

mixin({ a: 1 })

@tag('my-app')
class MyApp extends Component {
  render() {
    // this.a is 1
    return <div>{this.a}</div>
  }
}

render(<my-app />, 'body')
Update
Usage
update method is an important built-in core method for updating components themselves. For example:

tsx
import { tag, Component, h, render } from 'omi'

@tag('hello-omi')
class HelloOmi extends Component {

  count = 0
  
  plus = () => {
    this.count++
    this.update()
  }
  
  render(props) {
    return (
      <>
        <span >{this.count}</span>
        <buttom onClick={this.plus}>+1</buttom>
      </>
    )
  }
}

render(<hello-omi msg='Omi' />, 'body')
We strongly recommend using signals, so you don't have to pay attention to this API.