from fastapi import APIRouter

from app.schemas import StarterModuleOut

router = APIRouter(prefix="/api/modules", tags=["modules"])

DEFAULT_MODULES: list[StarterModuleOut] = [
    StarterModuleOut(
        id="linked-list-traversal",
        title="Singly Linked List Traversal",
        topic="Pointers & Linked Lists",
        difficulty="intermediate",
        source_code="""program LinkedListTraversal
dictionary
    head, nodeA, nodeB, nodeC, curr : pointer
algorithm
    {{ Allocate and link three nodes }}
    allocate(nodeA)
    allocate(nodeB)
    allocate(nodeC)
    nodeA^.info <- 10
    nodeB^.info <- 20
    nodeC^.info <- 30
    nodeA^.next <- nodeB
    nodeB^.next <- nodeC
    nodeC^.next <- NIL
    head <- nodeA

    {{ Traverse and print each node }}
    curr <- head
    while curr != NIL do
        print curr^.info
        curr <- curr^.next
    endwhile
endprogram""",
    ),
    StarterModuleOut(
        id="factorial-loop",
        title="Factorial with For Loop",
        topic="Loops",
        difficulty="intro",
        source_code="""program FactorialLoop
dictionary
    n, i : integer
algorithm
    {{ Compute 5! iteratively }}
    n <- 1
    for i = 1 to 5 do
        n <- n * i
    endfor
    print n
endprogram""",
    ),
    StarterModuleOut(
        id="binary-search",
        title="Binary Search on Array",
        topic="Searching & Arrays",
        difficulty="intermediate",
        source_code="""program BinarySearch
dictionary
    arr : array of integer
    low, high, mid, target, found : integer
algorithm
    {{ Sorted array search for 23 }}
    arr <- [4, 9, 15, 23, 42, 56, 71]
    target <- 23
    low <- 0
    high <- 6
    found <- -1
    while low <= high do
        mid <- (low + high) div 2
        if arr[mid] == target then
            found <- mid
            low <- high + 1
        else
            if arr[mid] < target then
                low <- mid + 1
            else
                high <- mid - 1
            endif
        endif
    endwhile
    print found
endprogram""",
    ),
    StarterModuleOut(
        id="stack-push-pop",
        title="Stack Push & Pop (Pointers)",
        topic="Stacks",
        difficulty="intermediate",
        source_code="""program StackPointerDemo
dictionary
    top, n1, n2, popped : pointer
algorithm
    {{ Push 100 then 200 onto linked stack }}
    top <- NIL
    allocate(n1)
    n1^.info <- 100
    n1^.next <- top
    top <- n1

    allocate(n2)
    n2^.info <- 200
    n2^.next <- top
    top <- n2
    print top^.info

    {{ Pop top element }}
    popped <- top
    top <- top^.next
    print top^.info
endprogram""",
    ),
    StarterModuleOut(
        id="bubble-sort",
        title="Bubble Sort Pass",
        topic="Sorting",
        difficulty="intermediate",
        source_code="""program BubbleSortDemo
dictionary
    arr : array of integer
    i, j, temp : integer
algorithm
    {{ Sort 4 elements ascending }}
    arr <- [34, 12, 25, 9]
    for i = 0 to 2 do
        for j = 0 to 2 - i do
            if arr[j] > arr[j + 1] then
                temp <- arr[j]
                arr[j] <- arr[j + 1]
                arr[j + 1] <- temp
            endif
        endfor
    endfor
    print arr
endprogram""",
    ),
    StarterModuleOut(
        id="recursive-fibonacci",
        title="Recursive Fibonacci",
        topic="Recursion",
        difficulty="advanced",
        source_code="""program RecursiveFibonacci
function fib(n : integer) -> integer
algorithm
    if n <= 1 then
        return n
    endif
    return fib(n - 1) + fib(n - 2)
endfunction

dictionary
    ans : integer
algorithm
    {{ Compute fib(4) recursively }}
    ans <- fib(4)
    print ans
endprogram""",
    ),
]


@router.get("", response_model=list[StarterModuleOut])
async def list_modules() -> list[StarterModuleOut]:
    return DEFAULT_MODULES
