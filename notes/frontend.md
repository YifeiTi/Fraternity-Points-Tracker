# Next.JS Silly Stuff

|Server Components|Client Components|
|-----|------|
|Server Components are useful for retrieving data and don't bundle with JS so it is quick and light|Client Components are good for interactivity but are heavier because it is all JS|
|Think fetches into variables| Think useStates|
|Doesn't need 'use client' at top of files| Need 'use client' at top of files and that changes everything into client components|
**Goal is to promote file separation, one file retrieves information from the backend and passes it to other files for rendering and interacting**

## Page Layout
- async functions should not make the whole component async, just declare the function itself as async if it is querying data
- Params is treated as a server object usually so it needs to be called outside the main function of the client component
> Separate the files into a server file and a component file. The page.tsx shouldn't be an async
- Sometimes arrow functions will either point to () or {}. The main difference is that the () returns JSX implicitly while {} allows you to return different thigns
- Redirecting Pages: Use Link from next/link or use the useRouter hook

## Tags
|Tag|Fact|
|---|----|
|<input>|Do not put the placeholder text between the tags, use a placeholder value instead|
|<div>, <main>| Do more or less the same thing and group elements up into blocks, main just has a semantic sense of being the main thing being displayed in the page|


## React Hooks

|Hook|Fact|
|----|----|
|useState|useState can have these extra <> for type declaration|
|useEffect|do a function when a thing changes|
|useRouter|Reroutes the user by using push()|

## Response Handling
### there are attributes that would check the response to see if the operation was successful or not
- response.ok
> .ok checks to see if the status code is between 200-299


## Problems I have ran into
- Collision with route naming members/all was treated the same as members/{id} in the backend 
> all would have precedence in the frontend and all would not be able to be treated as a memberid