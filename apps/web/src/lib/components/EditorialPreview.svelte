<script lang="ts">
  import { renderEditorialHtml, type EditorialInput } from "@mokusocial/template-engine";
  export let input: EditorialInput;
</script>

<iframe title="Aperçu template Mokultur" sandbox="allow-same-origin" srcdoc={renderEditorialHtml(input)} class="h-full w-full border-0" />
