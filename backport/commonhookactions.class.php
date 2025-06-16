<?php


if(file_exists(DOL_DOCUMENT_ROOT.'/core/class/commonhookactions.class.php')){
	require_once DOL_DOCUMENT_ROOT.'/core/class/commonhookactions.class.php';
}

if(class_exists('CommonHookActions')) {
	/**
	 * Class ActionsCollabtrackExtend
	 */
	if(method_exists('CommonHookActions', 'isContext')){
		class ActionsCollabtrackExtend extends CommonHookActions {}
	}
	else {
		class ActionsCollabtrackExtend extends CommonHookActions {
			/**
			 * Check context of hook
			 * @param array $parameters Hook parameters.
			 * @param array|string $allContexts Context to check
			 * @return bool
			 */
			protected function isContext($parameters, $allContexts)
			{
				if (is_array($allContexts)) {
					foreach ($allContexts as $context) {
						if ($this->isContext($parameters, $context)) {
							return true;
						}
					}
					return false;
				}
				if ($parameters['currentcontext'] == $allContexts) {
					return true;
				}
				$contexts = explode(':', $parameters['context']);
				return in_array($allContexts, $contexts);
			}
		}
	}


}
else
{
	/**
	 * Class ActionsCollabtrackExtend
	 */
	class ActionsCollabtrackExtend{
		/**
		 * Check context of hook
		 * @param array $parameters Hook parameters.
		 * @param array|string $allContexts Context to check
		 * @return bool
		 */
		protected function isContext($parameters, $allContexts)
		{
			if (is_array($allContexts)) {
				foreach ($allContexts as $context) {
					if ($this->isContext($parameters, $context)) {
						return true;
					}
				}
				return false;
			}
			if ($parameters['currentcontext'] == $allContexts) {
				return true;
			}
			$contexts = explode(':', $parameters['context']);
			return in_array($allContexts, $contexts);
		}
	}
}
